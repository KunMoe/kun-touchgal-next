import { isMainThread } from 'worker_threads'
import { all, and, or } from '@prisma/orm-postgres/orm-client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTimestamp } from '~/prisma/builder'
import { createSqlRecorder } from '~/prisma/__tests__/support/sqlRecorder'
import {
  dataStatements,
  expectEscapedIlike,
  expectFlatConditionalUpdate,
  expectSameClientTransaction,
  expectSingleDeleteReturning,
  expectStatementNames,
  pageQuery,
  relationCounts,
  whereConjuncts
} from '~/prisma/__tests__/support/sqlShape'
import { kunPageSlice } from '~/server/db/offsetPage'

// 编译契约: 应用代码依赖的那几条「Prisma 把这种写法编译成什么 SQL」。
// 这是对第三方编译器输出的契约测试, 不是在测自己的实现细节: 被依赖的输出只写在注释和
// 口头约定里时, 升级 @prisma/orm-* / pg 之后没有东西会提醒人去复验。
// 这里不连库 (见 support/sqlRecorder.ts); 各站点自己的调用由同目录外的 *.sql.test.ts 驱动。
//
// 变红时: 先判断新形状是否仍满足用例标题写的前提, 满足才改断言; 不满足就得改用到它的代码。

const recorder = createSqlRecorder()
const { prisma } = recorder
const { user, game, game_comment, game_resource } = prisma.orm.public

const verbs = (statements: { sql: string }[]) =>
  statements.map(({ sql }) => sql.split(' ')[0])

beforeEach(() => {
  recorder.reset()
})

describe('录制客户端', () => {
  it('自动提交的调用不在事务里, 事务里的调用连同 BEGIN / COMMIT 走同一条取出的连接', async () => {
    await user.where({ id: 1 }).select('id').first()
    const [read] = recorder.take()
    expect(read).toMatchObject({ transactionId: 0, inTransaction: false })

    await prisma.transaction(async (tx) => {
      await tx.orm.public.user.where({ id: 1 }).select('id').first()
    })
    const inTx = recorder.take()
    expect(verbs(inTx)).toEqual(['BEGIN', 'SELECT', 'COMMIT'])
    expect(new Set(inTx.map(({ transactionId }) => transactionId)).size).toBe(1)
    expect(inTx[0].transactionId).not.toBe(0)
    expect(inTx.map(({ inTransaction }) => inTransaction)).toEqual([
      false,
      true,
      true
    ])
    // 数「发了几条语句」时不算事务控制语句
    expect(dataStatements(inTx)).toEqual([inTx[1]])
  })

  it('一条语句都没录到时 take 抛错, 断言不会在空集合上通过', () => {
    expect(() => recorder.take()).toThrow('没有录到任何语句')
  })

  it('预置的行经 Prisma 按列类型的解码回到调用方', async () => {
    const registered = new Date('2026-01-02T03:04:05.678Z')
    recorder.reply(/FROM "public"\."user"/, {
      rows: [{ id: 7, name: 'kun', register_time: registered }]
    })

    await expect(
      user.where({ id: 7 }).select('id', 'name', 'register_time').first()
    ).resolves.toEqual({ id: 7, name: 'kun', register_time: registered })
  })
})

describe('条件更新 (CAS)', () => {
  it('标量条件的 updateAndCount 只发一条 UPDATE (没有先读后写), 守卫平铺在它自己的 WHERE 里', async () => {
    const count = await user
      .where({ id: 42, daily_check_in: 0 })
      .updateAndCount((row, { fns }) => ({
        moemoepoint: fns.add(row.moemoepoint, 5),
        daily_check_in: 1
      }))

    const statements = recorder.take()
    expect(statements).toHaveLength(1)
    expectFlatConditionalUpdate(statements, {
      table: 'user',
      guards: ['id', 'daily_check_in']
    })
    expect(count).toBe(1)
  })

  it('返回值取自这条 UPDATE 影响的行数: 库报告 0 行时为 0', async () => {
    recorder.reply(/^UPDATE/, { rowCount: 0 })

    await expect(
      user
        .where({ id: 42, daily_check_in: 0 })
        .updateAndCount({ daily_check_in: 1 })
    ).resolves.toBe(0)
  })

  it('比较条件 (gte / neq / 空值) 与分几次链上去的 where 同样平铺', async () => {
    await user
      .where({ id: 42 })
      .where((row) => and(row.moemoepoint.gte(30), row.name.neq('kun')))
      .where({ security_stamp: null })
      .updateAndCount({ name: 'kun' })

    expectFlatConditionalUpdate(recorder.take(), {
      table: 'user',
      guards: ['id', 'moemoepoint', 'name', 'security_stamp']
    })
  })

  it('事务里的条件更新与 BEGIN / COMMIT 同一条连接, 形状不变', async () => {
    await prisma.transaction(async (tx) => {
      await tx.orm.public.user
        .where({ id: 42 })
        .where((row) => row.moemoepoint.gte(20))
        .updateAndCount((row, { fns }) => ({
          moemoepoint: fns.subtract(row.moemoepoint, 10)
        }))
    })

    const statements = recorder.take()
    expectSameClientTransaction(statements, [/^UPDATE "public"\."user"/])
    expectFlatConditionalUpdate(statements, {
      table: 'user',
      guards: ['id', 'moemoepoint']
    })
  })

  // 带着唯一键的条件更新也可以用 updateFirst (要取回改后的行时), 别的守卫照样在同一条 UPDATE 里
  it('条件里有唯一键的 updateFirst 是一条平铺的 UPDATE … RETURNING, 命中 0 行返回 null', async () => {
    await expect(
      user
        .where({ id: 42, daily_check_in: 0 })
        .select('id')
        .updateFirst({ daily_check_in: 1 })
    ).resolves.toBeNull()

    const statements = recorder.take()
    expect(statements).toHaveLength(1)
    expect(statements[0].sql).toMatch(/ RETURNING "user"\."id"$/)
    expectFlatConditionalUpdate(statements, {
      table: 'user',
      guards: ['id', 'daily_check_in']
    })
  })

  // 负对照: 没有唯一键时它自己开事务, 先挑出一行、再按主键改, 守卫不在 UPDATE 里 —— 不是 CAS
  it('条件里没有唯一键的 updateFirst 先读后写', async () => {
    recorder.reply(/^SELECT/, { rows: [{ id: 42 }] })
    recorder.reply(/^UPDATE/, { rows: [{ id: 42 }] })
    await user
      .where({ daily_check_in: 0 })
      .select('id')
      .updateFirst({ daily_check_in: 1 })

    const statements = recorder.take()
    expect(verbs(statements)).toEqual(['BEGIN', 'SELECT', 'UPDATE', 'COMMIT'])
    expect(() =>
      expectFlatConditionalUpdate(statements, {
        table: 'user',
        guards: ['daily_check_in']
      })
    ).toThrow('daily_check_in')
  })

  // 负对照: 断言得认得出危险形状。关系过滤会被编译成 EXISTS 子查询, 并发下库不重新求值它
  it('关系过滤的 updateAndCount 被编译成子查询, 断言判它不是平铺的条件更新', async () => {
    await game_resource
      .where({ id: 7, status: 2 })
      .where((resource) => resource.game.some({ status: 0 }))
      .updateAndCount({ status: 0 })

    const statements = recorder.take()
    expect(statements[0].sql).toContain('EXISTS')
    expect(() =>
      expectFlatConditionalUpdate(statements, {
        table: 'game_resource',
        guards: ['id', 'status']
      })
    ).toThrow('子查询')
  })

  it('同一张表上不止一条 UPDATE 时断言不通过', async () => {
    const claim = () =>
      user
        .where({ id: 42, daily_check_in: 0 })
        .updateAndCount({ daily_check_in: 1 })
    await claim()
    await claim()

    expect(() =>
      expectFlatConditionalUpdate(recorder.take(), {
        table: 'user',
        guards: ['id', 'daily_check_in']
      })
    ).toThrow('恰好有一条')
  })

  it('守卫与别的条件 OR 在一起时断言不通过', async () => {
    await user
      .where((row) => or(row.id.eq(42), row.daily_check_in.eq(0)))
      .updateAndCount({ daily_check_in: 1 })

    expect(() =>
      expectFlatConditionalUpdate(recorder.take(), {
        table: 'user',
        guards: ['id', 'daily_check_in']
      })
    ).toThrow('合取条件')
  })

  it('守卫列不在 WHERE 里时断言不通过', async () => {
    await user.where({ id: 42 }).updateAndCount({ daily_check_in: 1 })

    expect(() =>
      expectFlatConditionalUpdate(recorder.take(), {
        table: 'user',
        guards: ['id', 'daily_check_in']
      })
    ).toThrow('daily_check_in')
  })
})

describe('条件的边界', () => {
  // 列表筛选处处把可能为空的数组直接交给 in / notIn
  it('空数组: in 一行都不命中, notIn 不排除任何行', async () => {
    await game
      .where((row) => row.id.in([]))
      .select('id')
      .first()
    await game
      .where((row) => row.id.notIn([]))
      .select('id')
      .first()

    const [none, every] = recorder.take()
    expect(none.sql).toMatch(/ WHERE FALSE LIMIT 1$/)
    expect(every.sql).toMatch(/ WHERE TRUE LIMIT 1$/)
  })

  // 少传了一个参数时, 条件不会悄悄消失、变成命中全表
  it('过滤值是 undefined 时抛错, 不发语句', async () => {
    const id = undefined as unknown as number

    await expect(
      (async () => user.where({ id }).updateAndCount({ bio: '' }))()
    ).rejects.toThrow()
    expect(() => recorder.take()).toThrow('没有录到任何语句')
  })

  // 类型上就编译不过; 绕过类型 (经 any 传进来的集合) 时运行期还有一道
  it('没有条件的写抛错, 要动全表得写 all()', async () => {
    await expect(
      // @ts-expect-error 没有 where 的集合上没有写方法
      (async () => user.updateAndCount({ daily_check_in: 0 }))()
    ).rejects.toMatchObject({ code: 'ORM.WHERE_MISSING' })
    expect(() => recorder.take()).toThrow('没有录到任何语句')

    await user.where(all()).updateAndCount({ daily_check_in: 0 })
    expect(recorder.take()).toHaveLength(1)
  })
})

describe('插入与删除', () => {
  // 只作记录: 两处资源删除已改为先 FOR UPDATE 再删, 不再依赖「返回值即删除瞬间的行」。
  // 变红时直接按新形状改断言即可
  it('按主键的 deleteFirst 是单条 DELETE … RETURNING', async () => {
    await game_resource.where({ id: 7 }).deleteFirst()

    expectSingleDeleteReturning(recorder.take(), 'game_resource')
  })

  // 撞唯一约束的行跳过, 不报错也不改它; 返回的是真插进去的行数
  it("onConflict: 'skip' 是一条 INSERT … ON CONFLICT DO NOTHING, 返回库报告的行数", async () => {
    recorder.reply(/^INSERT/, { rowCount: 1 })

    await expect(
      prisma.orm.public.user_game_favorite_folder_relation.createAndCount(
        [
          { folder_id: 1, game_id: 2 },
          { folder_id: 1, game_id: 3 }
        ],
        { onConflict: 'skip' }
      )
    ).resolves.toBe(1)

    const statements = recorder.take()
    expect(statements).toHaveLength(1)
    expect(statements[0].sql).toMatch(/ ON CONFLICT DO NOTHING$/)
  })
})

describe('大小写不敏感的匹配', () => {
  // 用户名与邮箱的精确匹配走 server/identity/lookup.ts 的 lower(列) = lower(输入) (用上索引)。
  // 别处没有 lower() 索引的精确匹配 (如 app/api/edit/duplicate) 与包含匹配的模式出自
  // server/db/likePattern.ts, 那里先转义 _ % 与反斜杠 (lint 的 kun/inv-db-01 执法); Prisma 哪天
  // 自己转义了这条会红, 那时 helper 与调用方要一并去掉, 否则转义两层
  it('ilike 被编译成不带 ESCAPE 的 ILIKE, 参数原样绑定, _ 和 % 是通配符', async () => {
    await user
      .where((row) => row.name.ilike('a_b%c'))
      .select('id')
      .first()

    const statements = recorder.take()
    expectEscapedIlike(statements, { column: 'name', bound: 'a_b%c' })
    // 负对照: 绑定的不是所要求的那个串时断言不通过
    expect(() =>
      expectEscapedIlike(statements, { column: 'name', bound: 'a\\_b\\%c' })
    ).toThrow()
    // 负对照: 带了 ESCAPE 子句就不再是「反斜杠转义」那套前提
    const [{ sql, values }] = statements
    expect(() =>
      expectEscapedIlike(
        [
          {
            ...statements[0],
            sql: sql.replace('ILIKE $1', "ILIKE $11 ESCAPE '!'"),
            values: [...values, ...Array(10).fill('a_b%c')]
          }
        ],
        { column: 'name', bound: 'a_b%c' }
      )
    ).toThrow('没有找到')
  })

  it('同一列上有多处 ILIKE 时逐处核对绑定值', async () => {
    await user
      .where((row) => or(row.name.ilike('first'), row.name.ilike('second')))
      .select('id')
      .first()

    expect(() =>
      expectEscapedIlike(recorder.take(), { column: 'name', bound: 'first' })
    ).toThrow()
  })
})

describe('关系计数', () => {
  // 编译成「对子表整表 GROUP BY 再连接」的话, 每次列表查询都要把整张点赞表聚合一遍 (Prisma 7 就是
  // 那样, 当时要靠一个恒真的关系过滤把条件带进去)
  it('是投影里的相关子查询, 只数这一行自己的子行, 没有 GROUP BY', async () => {
    await game_comment
      .where({ game_id: 9 })
      .select('id')
      .include('like_by', (like) => like.count())
      .limit(2)
      .all()

    const statements = recorder.take()
    expect(statements).toHaveLength(1)
    expect(relationCounts(statements)).toEqual([
      {
        field: 'like_by',
        table: 'user_game_comment_like_relation',
        foreignKey: 'comment_id',
        parent: 'game_comment',
        filters: []
      }
    ])
    expect(statements[0].sql).not.toMatch(/ GROUP BY | JOIN /)
  })

  it('计数自己的条件在子查询里, 不影响外层选出哪些行', async () => {
    await game_comment
      .where({ game_id: 9 })
      .select('id')
      .include('like_by', (like) => like.where({ user_id: 5 }).count())
      .all()

    const statements = recorder.take()
    expect(relationCounts(statements)).toMatchObject([
      { filters: ['"user_game_comment_like_relation"."user_id" = $1'] }
    ])
    expect(whereConjuncts(statements[0])).toEqual([
      '"game_comment"."game_id" = $2'
    ])
  })
})

// 改写在 prisma/offsetPageLookup.ts: PostgreSQL 的 OFFSET 排在投影之后, 不改写的话被跳过的每一行也把
// 关系的子查询算一遍 (执行起来的样子见 server/db/__tests__/offsetPage.db.test.ts)
describe('offset 分页', () => {
  const COMMENT = '"public"."game_comment"'
  const ORDER = '"game_comment"."created" DESC, "game_comment"."id" DESC'
  const page = kunPageSlice({ page: 3, limit: 20 }, [
    { created: 'desc' },
    { id: 'desc' }
  ])

  it('条件、条数与偏移都在只取 id 的子查询里, 外层按 id 取这一页的列与关系', async () => {
    await game_comment
      .where({ status: 0 })
      .select('id')
      .include('like_by', (like) => like.where({ user_id: 5 }).count())
      .with(page)
      .all()

    const statements = recorder.take()
    expect(statements).toHaveLength(1)
    // 关系只出现在外层的投影里, 里层一个都没有
    expect(relationCounts(statements)).toHaveLength(1)
    expect(pageQuery(statements[0]).sql).toBe(
      `SELECT "game_comment"."id" AS "id" FROM ${COMMENT} ` +
        `WHERE "game_comment"."status" = $2 ORDER BY ${ORDER} LIMIT $3 OFFSET $4`
    )
    expect(statements[0].values.map(Number)).toEqual([5, 0, 20, 40])
  })

  it('没有条件、没有关系的读取同形', async () => {
    await game_comment.select('content').with(page).all()

    expect(recorder.take().map(({ sql }) => sql)).toEqual([
      `SELECT "game_comment"."content" AS "content" FROM ${COMMENT} ` +
        `WHERE "game_comment"."id" IN (SELECT "game_comment"."id" AS "id" FROM ${COMMENT} ` +
        `ORDER BY ${ORDER} LIMIT $1 OFFSET $2) ORDER BY ${ORDER}`
    ])
  })

  it('按关联行的数目排序: 里外两层用同一个排序键', async () => {
    await game_comment
      .where({ game_id: 9 })
      .select('id')
      .with(
        kunPageSlice({ page: 2, limit: 10 }, [
          { like_by: { _count: 'desc' } },
          { id: 'desc' }
        ])
      )
      .all()

    const [statement] = recorder.take()
    expect(pageQuery(statement).sql).toMatch(
      / ORDER BY \(SELECT COUNT\(.+\) DESC, "game_comment"\."id" DESC LIMIT \$2 OFFSET \$3$/
    )
    expect(statement.values.map(Number)).toEqual([9, 10, 10])
  })

  it('不带 offset 的读取与去重之后再分页的读取原样发出', async () => {
    await game_comment.where({ game_id: 9 }).select('id').limit(5).all()
    await game_comment.select('id').distinct('game_id').with(page).all()

    for (const { sql } of recorder.take()) {
      expect(sql).not.toContain('"game_comment"."id" IN (')
    }
  })
})

describe('行锁', () => {
  // server/db/locks.ts 的加锁顺序 (按 id 升序) 与「拿锁时按最新版本复检条件」都靠它: 加锁节点在
  // 排序之上, 条件是这一层自己的 WHERE
  it.each([
    ['forUpdate', 'FOR UPDATE'],
    ['forNoKeyUpdate', 'FOR NO KEY UPDATE'],
    ['forShare', 'FOR SHARE'],
    ['forKeyShare', 'FOR KEY SHARE']
  ] as const)(
    '%s 写在排序之后, 只锁目标表, 条件平铺',
    async (method, strength) => {
      await prisma.transaction(async (tx) => {
        await tx.orm.public.game_comment
          .where((comment) => comment.id.in([7, 3]))
          .where({ status: 0 })
          .select('id')
          .orderBy((comment) => comment.id.asc())
          [method]()
          .all()
      })

      const [lock] = expectSameClientTransaction(recorder.take(), [
        /^SELECT "game_comment"/
      ])
      expect(lock.sql).toMatch(
        new RegExp(
          ` ORDER BY "game_comment"\\."id" ASC ${strength} OF "game_comment"$`
        )
      )
      expect(whereConjuncts(lock)).toEqual([
        '"game_comment"."id" IN ($1, $2)',
        '"game_comment"."status" = $3'
      ])
    }
  )

  it('skipLocked 接在锁的后面', async () => {
    await prisma.transaction(async (tx) => {
      await tx.orm.public.shop_code
        .where({ offer_id: 1 })
        .select('id')
        .forUpdate({ skipLocked: true })
        .first()
    })

    const [lock] = expectSameClientTransaction(recorder.take(), [/^SELECT/])
    expect(lock.sql).toMatch(/ LIMIT 1 FOR UPDATE OF "shop_code" SKIP LOCKED$/)
  })
})

describe('事务里的原生语句', () => {
  const lockStat = (client: Pick<typeof prisma, 'execute' | 'raw'>) =>
    client.execute(
      client.raw.sql`SELECT pg_advisory_xact_lock(${481002}, ${5})`
        .affectedCount()
        .build()
    )

  // 这里只能证明锁与后续写入发在同一条连接、同一个事务里; 锁是否真的互斥、是否持有到提交
  // 要在真库上看
  it('通告锁与 BEGIN / COMMIT 以及随后的写入在同一条连接上', async () => {
    await prisma.transaction(async (tx) => {
      await lockStat(tx)
      await tx.orm.public.game_rating_stat
        .where({ game_id: 5 })
        .deleteAndCount()
    })

    const [lock] = expectSameClientTransaction(recorder.take(), [
      /^SELECT pg_advisory_xact_lock\(\$1, \$2\)$/,
      /^DELETE FROM "public"\."game_rating_stat"/
    ])
    expect(lock.values).toEqual([481002, 5])
  })

  // 负对照: 回调里误用了全局的 prisma 而不是 tx, 锁就取在另一条连接上, 语句结束即释放
  it('通告锁没有发在事务的连接上时断言不通过', async () => {
    await prisma.transaction(async (tx) => {
      await lockStat(prisma)
      await tx.orm.public.game_rating_stat
        .where({ game_id: 5 })
        .deleteAndCount()
    })

    expect(() =>
      expectSameClientTransaction(recorder.take(), [
        /^SELECT pg_advisory_xact_lock/
      ])
    ).toThrow('事务里没有按顺序找到')
  })

  it('事务里的语句出错时 ROLLBACK 发在同一条连接上', async () => {
    recorder.reply(/^DELETE/, {
      error: { severity: 'ERROR', code: 'XX000', message: 'boom' }
    })

    await expect(
      prisma.transaction(async (tx) => {
        await tx.orm.public.user_game_favorite_folder_relation
          .where({ folder_id: 5 })
          .deleteAndCount()
      })
    ).rejects.toThrow()

    const statements = recorder.take()
    expect(verbs(statements)).toEqual(['BEGIN', 'DELETE', 'ROLLBACK'])
    expect(
      new Set(statements.map(({ transactionId }) => transactionId)).size
    ).toBe(1)
    // 负对照: 回滚掉的事务不满足「同一连接上的已提交事务」
    expect(() => expectSameClientTransaction(statements, [])).toThrow(
      '没有以 COMMIT 结束'
    )
  })
})

describe('参数编码', () => {
  describe('时间', () => {
    beforeEach(() => {
      // 进程时区不是 UTC 时才分得清「UTC 墙钟」与「本地墙钟」; CI 的时区是 UTC
      vi.stubEnv('TZ', 'Asia/Shanghai')
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-20T01:02:03.004Z'))
    })

    afterEach(() => {
      vi.useRealTimers()
      vi.unstubAllEnvs()
    })

    // 全库的时间列是无时区的 timestamp, 约定存 UTC 墙钟; 靠的是 Prisma 把 Date 格式化成
    // 不带偏移的 UTC 时间串, 库的会话时区才无关紧要。
    // worker 线程里改 TZ 不生效, 所以 --pool=threads 下跳过 (默认的 forks 池在主线程里跑)
    it.skipIf(!isMainThread)(
      'Date 参数与 @updatedAt 以不带偏移的 UTC 墙钟字符串绑定, 与进程时区无关',
      async () => {
        expect(new Date().getTimezoneOffset()).toBe(-480)

        await user
          .where({ id: 42 })
          .where((row) =>
            row.register_time.lt(new Date('2026-11-19T23:59:59.500Z'))
          )
          .updateAndCount({ bio: '' })
        const [update] = recorder.take()
        // 条件里的 Date 参数, 以及 @updatedAt 取的当前时间
        expect(update.values).toContain('2026-11-19T23:59:59.500')
        expect(update.values).toContain('2026-11-20T01:02:03.004')

        const since = new Date('2026-11-19T16:00:00.250Z')
        await prisma.execute(
          prisma.raw
            .sql`DELETE FROM moderation_task WHERE next_attempt < ${kunTimestamp(since)}`
            .affectedCount()
            .build()
        )
        const [raw] = recorder.take()
        expect(raw.values).toEqual(['2026-11-19T16:00:00.250'])
      }
    )
  })

  // 库里的 id 都是 int4。越界的整数与小数都不在客户端被拦下, 原样发给库, 由库拒绝
  // (见 error-contract.test.ts); 所以用户输入要在 Zod 层卡住 (validations/primitives.ts 的 kunId)
  it.each([2147483648, 5.5])('Int 参数 %d 原样发给库', async (id) => {
    await user.where({ id }).select('id').first()

    expect(Number(recorder.take()[0].values[0])).toBe(id)
  })
})

describe('语句名', () => {
  it('模型调用与原生语句都带着由自身文本派生的名字, 事务控制语句不带', async () => {
    await user.where({ id: 1 }).select('id').first()
    await prisma.query(
      prisma.raw.sql`SELECT id FROM game WHERE id = ${1}`
        .returnsRow({ id: 'pg/int4@1' })
        .build()
    )
    await prisma.transaction(async (tx) => {
      await tx.orm.public.user.where({ id: 1 }).updateAndCount({ bio: '' })
    })

    const statements = recorder.take()
    expect(dataStatements(statements)).toHaveLength(3)
    expectStatementNames(statements)
    expect(statements.find(({ sql }) => sql === 'BEGIN')?.name).toBeUndefined()
    // 负对照: 有一条没带名字、或带的不是由它自己的文本派生的名字, 都不通过
    expect(() =>
      expectStatementNames([{ ...statements[0], name: undefined }])
    ).toThrow('没有带上派生的名字')
    expect(() =>
      expectStatementNames([{ ...statements[0], name: statements[1].name }])
    ).toThrow('没有带上派生的名字')
  })

  // 语句按文本命名、在每条连接上只增不减地缓存: 页码写进文本的话, 访客翻到哪一页就多留一条
  it('分页的不同页共用一条语句', async () => {
    for (const page of [1, 2, 500]) {
      await game
        .select('id')
        .with(kunPageSlice({ page, limit: 24 }, [{ id: 'desc' }]))
        .all()
    }

    const statements = recorder.take()
    expect(new Set(statements.map(({ name }) => name)).size).toBe(1)
    expect(statements.map(({ values }) => values.map(Number))).toEqual([
      [24, 0],
      [24, 24],
      [24, 11976]
    ])
  })
})
