import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import type { KunTx } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate } from '~/utils/isoDate'
import { isCreatorRole } from '~/constants/permission'
import { CREATOR_APPLY_MIN_RESOURCES } from '~/constants/ticket'
import type { CreatorApplicationStatus } from '~/constants/ticket'
import type { CreatorEligibility } from '~/types/api/apply'
import type { AdminCreator } from '~/types/api/admin'

// 创作者申请 (creator_application) 的判定、提交与后台列表; 后台的同意 / 拒绝见文件末尾。
// 「能不能申请」只有 getCreatorEligibility 一份判定: /apply 页、GET /api/apply/status 与提交都
// 经它, 提交时在申请人的 user 行锁下再判一次

const countResources = (db: KunTx, uid: number) =>
  kunCount(db.orm.public.game_resource.where({ user_id: uid }))

// 角色读库里的 user.role, 不读会话里的 (刚被提拔的人会话里还是旧角色)。没有会话、账号已不在
// 都按游客
export const getCreatorEligibility = async (
  uid: number | null,
  db: KunTx = prisma
): Promise<CreatorEligibility> => {
  if (!uid) {
    return { kind: 'guest' }
  }
  const user = await db.orm.public.user
    .where({ id: uid })
    .select('role')
    .first()
  if (!user) {
    return { kind: 'guest' }
  }
  if (isCreatorRole(user.role)) {
    return { kind: 'creator' }
  }
  const [resourceCount, pending] = await Promise.all([
    countResources(db, uid),
    db.orm.public.creator_application
      .where({ user_id: uid, status: 'pending' })
      .select('id')
      .first()
  ])
  if (pending) {
    return { kind: 'pending', applicationId: pending.id, resourceCount }
  }
  return resourceCount >= CREATOR_APPLY_MIN_RESOURCES
    ? { kind: 'eligible', resourceCount }
    : { kind: 'insufficient', resourceCount }
}

const SUBMIT_REJECTIONS: Record<
  Exclude<CreatorEligibility['kind'], 'eligible'>,
  string
> = {
  // 走不到: 判定之前已在同一个事务里锁住了这一行, 别的事务删不掉它。只为穷尽
  guest: '未找到该用户',
  creator: '您已经是一名创作者了! 无需重复申请',
  pending: '您有一条正在进行中的申请, 请等待该申请的完成',
  insufficient: '您暂时不可以申请成为创作者, 您可以继续发布资源'
}

// 一人同一时刻至多一条待处理的申请: 先锁申请人自己的 user 行, 同一个人的两次提交在这里排队,
// 后到的那次在锁下判定时就看得到前一条 (LOCK_PROTOCOL 规则 U)
export const submitCreatorApplication = async (uid: number) => {
  const failure = await kunTx('creator.apply', async (ctx) => {
    const { tx } = ctx
    const locked = await tx.orm.public.user
      .where({ id: uid })
      .select('id')
      .forUpdate()
      .first()
    if (!locked) {
      ctx.fail('未找到该用户')
    }
    const eligibility = await getCreatorEligibility(uid, tx)
    if (eligibility.kind !== 'eligible') {
      ctx.fail(SUBMIT_REJECTIONS[eligibility.kind])
    }
    await tx.orm.public.creator_application.create({ user_id: uid })
  })
  return typeof failure === 'string' ? failure : {}
}

export const listCreatorApplications = async (input: {
  page: number
  limit: number
}) => {
  const [rows, total] = await Promise.all([
    prisma.orm.public.creator_application
      .select('id', 'status', 'created')
      .include('user', (user) =>
        kunRequired(
          user
            .select('id', 'name', 'avatar')
            .include('game_resource', (resource) => resource.count())
        )
      )
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(prisma.orm.public.creator_application)
  ])

  const creators: AdminCreator[] = rows.map((row) => ({
    id: row.id,
    status: row.status as CreatorApplicationStatus,
    user: { id: row.user.id, name: row.user.name, avatar: row.user.avatar },
    resourceCount: row.user.game_resource,
    created: toKunIsoDate(row.created)
  }))
  return { creators, total }
}

// 后台同意 / 拒绝之前读申请人: 申请人取自申请行, 不由请求给出。user_id 不会变, 可以在事务之前
// 读; 「还没被处理」只由那两个入口事务里的第一条语句 (条件更新) 判定。
// 同意与拒绝的事务写在各自的 route 文件里: 管理审计按入口的导入闭包对账
// (app/api/__tests__/routeManifest.test.ts), 两个动作放进同一个被共用的模块, 两个入口就都
// 「写得到」对方的动作
export const readCreatorApplicant = async (id: number) => {
  const row = await prisma.orm.public.creator_application
    .where({ id })
    .select('user_id')
    .include('user', (user) => kunRequired(user.select('name')))
    .first()
  if (!row) {
    return null
  }
  return {
    uid: row.user_id,
    name: row.user.name,
    resourceCount: await countResources(prisma, row.user_id)
  }
}
