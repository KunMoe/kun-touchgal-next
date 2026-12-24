import { beforeEach, describe, expect, it } from 'vitest'
import { SqlQueryError } from '@prisma/orm-family-sql/errors'
import { pgErrors } from '~/prisma/__tests__/support/pgErrorFixtures'
import { createSqlRecorder } from '~/prisma/__tests__/support/sqlRecorder'
import { kunExisting } from '~/server/db/rows'
import { isPrismaTransactionConflict } from '~/server/db/txErrors'
import { kunViolationOf } from '~/server/db/violations'

// 错误映射契约: 驱动报的 PostgreSQL 错误经 Prisma 之后, 应用拿到的是什么。应用的两份判据 ——
// kunViolationOf (违例文案) 与 isPrismaTransactionConflict (事务重放) —— 在这里对着映射的真实
// 产出求值; 它们各自的单测用的是手写对象, 映射变了照样绿。
// 不连库 (见 support/sqlRecorder.ts); 回放的字段集取自真库, 由 pgErrorFixtures.db.test.ts 保鲜。

const recorder = createSqlRecorder()
const { prisma } = recorder
const { user, user_conversation } = prisma.orm.public

const errorOf = async (run: () => Promise<unknown>) => {
  try {
    await run()
  } catch (error) {
    return error
  }
  throw new Error('expected the call to reject')
}

const rename = () => user.where({ id: 42 }).updateAndCount({ name: 'kun' })
const newConversation = () =>
  user_conversation.create({ user_a_id: 1, user_b_id: 2 })

beforeEach(() => {
  recorder.reset()
})

describe('约束类违例', () => {
  it('唯一约束 (23505): SqlQueryError 带着 SQLSTATE、约束名与表名', async () => {
    recorder.reply(/^UPDATE/, { error: pgErrors.uniqueViolation })

    const error = await errorOf(rename)

    expect(error).toBeInstanceOf(SqlQueryError)
    expect(error).toMatchObject({
      sqlState: '23505',
      constraint: 'user_name_key',
      table: 'user'
    })
    expect(kunViolationOf(error)).toBe('unique')
    expect(isPrismaTransactionConflict(error)).toBe(false)
  })

  it('复合唯一约束同样给出约束名', async () => {
    recorder.reply(/^INSERT/, { error: pgErrors.uniqueViolationComposite })

    const error = await errorOf(newConversation)

    expect(kunViolationOf(error)).toBe('unique')
    expect(error).toMatchObject({
      constraint: 'user_conversation_user_a_id_user_b_id_key'
    })
  })

  it('外键 (23503)', async () => {
    recorder.reply(/^INSERT/, { error: pgErrors.foreignKeyViolation })

    const error = await errorOf(newConversation)

    expect(error).toMatchObject({ sqlState: '23503' })
    expect(kunViolationOf(error)).toBe('foreignKey')
  })

  it('原生语句里撞的约束同样认得出', async () => {
    recorder.reply(/^INSERT/, { error: pgErrors.uniqueViolationComposite })

    const error = await errorOf(() =>
      prisma.execute(
        prisma.raw
          .sql`INSERT INTO user_conversation (user_a_id, user_b_id) VALUES (${1}, ${2})`
          .affectedCount()
          .build()
      )
    )

    expect(kunViolationOf(error)).toBe('unique')
  })

  // 改 / 删命中 0 行不抛错, 返回 null: 目标行必须还在的调用套上 kunExisting
  it.each([
    [
      'updateFirst',
      () => user.where({ id: 42 }).select('id').updateFirst({ bio: '' })
    ],
    [
      'deleteFirst',
      () => prisma.orm.public.game.where({ id: 42 }).select('id').deleteFirst()
    ]
  ])(
    '%s 命中 0 行返回 null, kunExisting 把它变成 rowMissing',
    async (_operation, run) => {
      await expect(run()).resolves.toBeNull()

      const error = await errorOf(async () => kunExisting(await run()))
      expect(kunViolationOf(error)).toBe('rowMissing')
    }
  )

  it('firstOrThrow 没读到行同样是 rowMissing', async () => {
    const error = await errorOf(() =>
      user.where({ id: 42 }).select('id').firstOrThrow()
    )

    expect(kunViolationOf(error)).toBe('rowMissing')
  })

  // 不在违例表里: 这是该在 Zod 层拦下的输入, 由 kunRoute 记日志后原样抛出
  it.each([
    ['越界的 int4 参数 (22003)', pgErrors.valueOutOfRange, 2147483648],
    ['小数的 int4 参数 (22P02)', pgErrors.invalidInteger, 5.5]
  ])('%s 不算可翻译的违例', async (_name, reported, id) => {
    recorder.reply(/^SELECT/, { error: reported })

    const error = await errorOf(() => user.where({ id }).select('id').first())

    expect(error).toMatchObject({ sqlState: reported.code })
    expect(kunViolationOf(error)).toBeUndefined()
  })
})

describe.each([
  ['死锁 (40P01)', pgErrors.deadlockDetected],
  ['串行化失败 (40001)', pgErrors.serializationFailure]
])('事务冲突: %s', (_name, conflict) => {
  const bump = (client: Pick<typeof prisma, 'orm'>) =>
    client.orm.public.user.where({ id: 42 }).updateAndCount((row, { fns }) => ({
      moemoepoint: fns.add(row.moemoepoint, 1)
    }))
  const bumpRaw = (client: Pick<typeof prisma, 'execute' | 'raw'>) =>
    client.execute(
      client.raw.sql`UPDATE game SET view = view + 1 WHERE id = ${1}`
        .affectedCount()
        .build()
    )

  it.each([
    ['事务里的模型调用', () => prisma.transaction((tx) => bump(tx))],
    ['自动提交的模型调用', () => bump(prisma)],
    ['事务里的原生语句', () => prisma.transaction((tx) => bumpRaw(tx))],
    ['自动提交的原生语句', () => bumpRaw(prisma)]
  ])(
    '%s: 抛出的就是带 SQLSTATE 的那个错误, 判据认得出',
    async (_where, run) => {
      recorder.reply(/^UPDATE/, { error: conflict })

      const error = await errorOf(run)

      expect(error).toMatchObject({ sqlState: conflict.code })
      expect(isPrismaTransactionConflict(error)).toBe(true)
      expect(kunViolationOf(error)).toBeUndefined()
    }
  )

  // 可串行化的事务可以每条语句都成功、到提交时才失败: 这时抛的是提交失败, 库的错误在 cause 里
  it('COMMIT 时才报出来: 判据从 cause 里认出', async () => {
    recorder.reply(/^COMMIT/, { error: conflict })

    const error = await errorOf(() => prisma.transaction((tx) => bump(tx)))

    expect(error).toMatchObject({ code: 'RUNTIME.TRANSACTION_COMMIT_FAILED' })
    expect(isPrismaTransactionConflict(error)).toBe(true)
  })
})
