import { randomUUID } from 'crypto'
import { readFileSync } from 'fs'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract,
  statementOf
} from '~/server/db/__tests__/dbContract'
import { kunExisting } from '~/server/db/rows'
import { ADMIN_LOG_CONTENT_LIMIT } from '~/constants/admin'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

// 管理审计在真实 PostgreSQL 上的行为 (运行方式见 server/db/__tests__/dbContract.ts)。
// 单元测试里的 admin_log 是假对象; 这里钉住三件只有真库说得清的事: 入口截出来的正文一定放得进列、
// 名称快照在账号删除之后还在、0023 的回填只补得到账号还在的行

describe.skipIf(!dbContractUrl)('管理审计 on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let kunTx: typeof import('~/server/db/tx').kunTx
  let audit: typeof import('~/server/audit/adminAudit')
  let getLog: typeof import('~/app/api/admin/log/service').getLog
  let createdUserIds: number[] = []
  let baselineLogId = 0

  beforeAll(async () => {
    prisma = await openDbContract()
    ;({ kunTx } = await import('~/server/db/tx'))
    audit = await import('~/server/audit/adminAudit')
    ;({ getLog } = await import('~/app/api/admin/log/service'))
    const { newest } = await prisma.orm.public.admin_log.aggregate((log) => ({
      newest: log.max('id')
    }))
    baselineLogId = newest ?? 0
  })

  afterEach(async () => {
    await prisma.orm.public.admin_log
      .where((log) => log.id.gt(baselineLogId))
      .deleteAndCount()
    await prisma.orm.public.user
      .where((user) => user.id.in(createdUserIds))
      .deleteAndCount()
    createdUserIds = []
  })

  afterAll(async () => {
    await closeDbContract()
  })

  const newAdmin = async () => {
    const user = await prisma.orm.public.user.select('id', 'name').create({
      name: randomUUID().slice(0, 17),
      email: `${randomUUID()}@example.com`,
      password: 'hash',
      role: 4
    })
    createdUserIds.push(user.id)
    return kunTestActor({ uid: user.id, role: 4, name: user.name })
  }

  const logs = () =>
    prisma.orm.public.admin_log
      .where((log) => log.id.gt(baselineLogId))
      .orderBy((log) => log.id.asc())
      .all()

  it('写入一行: 类型由动作查表, 带操作者的 uid 与名称快照', async () => {
    const admin = await newAdmin()

    await audit.recordAdminAudit(prisma, admin, {
      action: 'oidc_client.delete',
      summary: '管理员删除了 OIDC 客户端'
    })

    expect(await logs()).toMatchObject([
      {
        type: 'delete',
        user_id: admin.uid,
        actor_name: admin.name,
        content: '管理员删除了 OIDC 客户端'
      }
    ])
  })

  // content 是 VarChar(10007), 超长触发 22001 并连带回滚所在的业务事务。入口无条件截到列宽以内:
  // 码元数不小于字符数, 所以按码元截出来的一定放得下
  it('超长的正文截到列宽以内才写入: 整段都是代理对、恰好等于列宽的也放得下', async () => {
    const admin = await newAdmin()

    for (const summary of [
      '字'.repeat(ADMIN_LOG_CONTENT_LIMIT * 3),
      '😀'.repeat(ADMIN_LOG_CONTENT_LIMIT),
      '字'.repeat(ADMIN_LOG_CONTENT_LIMIT)
    ]) {
      await audit.recordAdminAudit(prisma, admin, {
        action: 'user.update',
        summary
      })
    }

    const [long, astral, exact] = await logs()
    expect(long.content).toHaveLength(ADMIN_LOG_CONTENT_LIMIT - 1)
    expect(long.content.endsWith('...(truncated)')).toBe(true)
    expect(astral.content.endsWith('...(truncated)')).toBe(true)
    expect(exact.content).toBe('字'.repeat(ADMIN_LOG_CONTENT_LIMIT))
  })

  // 列宽还在: 绕过入口直写超长正文, 库照旧拒收 (这正是 kun/inv-audit-01 不许直写的原因之一)
  it('绕过入口直写超过列宽的正文: 库拒收', async () => {
    const admin = await newAdmin()

    await expect(
      prisma.orm.public.admin_log.create({
        type: 'update',
        user_id: admin.uid,
        content: '长'.repeat(ADMIN_LOG_CONTENT_LIMIT + 1)
      })
    ).rejects.toMatchObject({ kind: 'sql_query', sqlState: '22001' })
    expect(await logs()).toEqual([])
  })

  it('传事务客户端: 业务失败时日志随事务回滚', async () => {
    const admin = await newAdmin()

    const result = await kunTx('contract', async (ctx) => {
      await audit.recordAdminAudit(ctx.tx, admin, {
        action: 'comment.delete',
        summary: '不该留下'
      })
      ctx.fail('不行')
    })

    expect(result).toBe('不行')
    expect(await logs()).toEqual([])
  })

  // 外键是 ON DELETE SET NULL (0014): 行留着, user_id 置空; 认人只能靠写入时记下的名字
  it('操作者账号删除之后: 日志还在, user_id 为空, 名称快照不变, 读侧带出它', async () => {
    const admin = await newAdmin()
    await audit.recordAdminAudit(prisma, admin, {
      action: 'setting.register',
      summary: '管理员关闭了用户注册'
    })

    kunExisting(
      await prisma.orm.public.user
        .where({ id: admin.uid })
        .select('id')
        .deleteFirst()
    )

    expect(await logs()).toMatchObject([
      { user_id: null, actor_name: admin.name, content: '管理员关闭了用户注册' }
    ])
    const page = await getLog({ page: 1, limit: 30 })
    expect(
      page.logs.find((log) => log.content === '管理员关闭了用户注册')
    ).toMatchObject({ user: null, actorName: admin.name })
  })

  it('操作者不存在: 外键拒收, 同事务的写入不落库', async () => {
    const ghost = kunTestActor({ uid: 2147480000, role: 4, name: 'ghost' })

    await expect(
      audit.recordAdminAudit(prisma, ghost, {
        action: 'user.update',
        summary: 'x'
      })
    ).rejects.toMatchObject({ kind: 'sql_query', sqlState: '23503' })
    expect(await logs()).toEqual([])
  })

  it('没有会话的写者: 挂在给定账号名下, 不记名称快照; 账号已删除时两列都空', async () => {
    const owner = await newAdmin()

    await audit.recordSystemAudit(prisma, owner.uid, {
      action: 'mail_campaign.finish',
      summary: '群发邮件任务 #1 已发送完毕'
    })
    await audit.recordSystemAudit(prisma, null, {
      action: 'mail_campaign.finish',
      summary: '群发邮件任务 #2 已发送完毕'
    })

    expect(await logs()).toMatchObject([
      { type: 'update', user_id: owner.uid, actor_name: null },
      { type: 'update', user_id: null, actor_name: null }
    ])
  })

  // 0023 的语句原样执行: 只填账号还在、快照为空的行; 已有快照的不覆盖, 可以重复执行
  it('0023 的回填: 账号还在的补上现在的名字, 账号已删的留空, 已有快照的不动', async () => {
    const admin = await newAdmin()
    const gone = await newAdmin()
    const rows = await prisma.orm.public.admin_log.select('id').createAll([
      { type: 'update', user_id: admin.uid, content: '旧行' },
      { type: 'update', user_id: gone.uid, content: '账号将被删除的旧行' },
      {
        type: 'update',
        user_id: admin.uid,
        actor_name: '写入时的名字',
        content: '新行'
      }
    ])
    kunExisting(
      await prisma.orm.public.user
        .where({ id: gone.uid })
        .select('id')
        .deleteFirst()
    )

    const backfill = readFileSync(
      new URL(
        '../../../db/migrations/0023_admin_log_actor_name_backfill.sql',
        import.meta.url
      ),
      'utf-8'
    )
    const fillNames = statementOf(backfill).affectedCount().build()
    await prisma.execute(fillNames)
    await prisma.execute(fillNames)

    expect(
      (await logs())
        .filter((log) => rows.some((row) => row.id === log.id))
        .map((log) => log.actor_name)
    ).toEqual([admin.name, null, '写入时的名字'])
  })
})
