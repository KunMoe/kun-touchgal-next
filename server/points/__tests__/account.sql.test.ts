import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '~/prisma/generated/prisma/client'
import { insertedRows } from '~/prisma/__tests__/support/sqlInsert'
import {
  dataStatements,
  expectFlatConditionalUpdate,
  expectSameClientTransaction
} from '~/prisma/__tests__/support/sqlShape'
import type { KunTx } from '~/prisma/index'

// 萌萌点写者依赖的编译器输出 (server/points/account.ts 文件头那段注释的可执行版本), 不连库:
// - 有守卫的扣费与领取是一条平铺 WHERE 的条件 UPDATE (守卫不进子查询, 并发下由库在目标行上
//   重新求值), 余额真的变了才在同一个事务里接一条流水 INSERT; UPDATE 影响 0 行时没有 INSERT
// - 无守卫的发放与收回: 余额 UPDATE 之后, 同一个事务里一条流水 INSERT
// - 取消点赞: 余额 UPDATE 之后才在同一个事务里找近期那行「被点赞」(按 id 倒序取一行, 走
//   (user_id, id) 索引), 找到就按 id 删掉它, 没有才写流水 INSERT
// - 在顶层客户端上调用时, 第一条语句发出之前就抛错 (余额与流水不在同一个事务里就对不上)
// 库在并发下怎么执行这些语句由 ledger.db.test.ts 与签到的 route.db.test.ts 在真库上守护

const recorder = await vi.hoisted(async () =>
  (await import('~/prisma/__tests__/support/sqlRecorder')).createSqlRecorder()
)

vi.mock('~/prisma/index', () => recorder.module)

vi.mock('~/utils/random', () => ({ randomNormalInt: () => 5 }))

import {
  adjustPoints,
  claimCheckIn,
  creditGalgamePublish,
  creditPoints,
  reverseCredit,
  revokeCredits,
  spendOnConversation,
  spendOnRename,
  spendOnShopOrder
} from '~/server/points/account'

const UID = 42
const USER_UPDATE = /^UPDATE "public"\."user"/
const LEDGER_INSERT = /^INSERT INTO "public"\."point_ledger"/
const LEDGER_SELECT = /^SELECT .* FROM "public"\."point_ledger"/
const LEDGER_DELETE = /^DELETE FROM "public"\."point_ledger"/

const collapse = (sql: string) => sql.replace(/\s+/g, ' ').trim()

// 不带 select 的 update 会 RETURNING user 的全部列, 映射要求每一列都在。这里不看返回值,
// 列名取自生成的 client (user 加列之后不用跟着改), 值一律给 null
const anyUserRow = () =>
  Object.fromEntries(
    Object.values(Prisma.UserScalarFieldEnum).map((column) => [column, null])
  )

const inTransaction = (run: (tx: KunTx) => Promise<unknown>) =>
  recorder.prisma.$transaction((tx) => run(tx))

interface LedgerRow {
  user_id: number
  delta: number
  reason: string
}

// 事务里恰好一条流水 INSERT, 写入的列恰是 user_id / delta / reason 与客户端填的 created
const expectLedgerInsert = (
  body: ReturnType<typeof expectSameClientTransaction>,
  rows: LedgerRow[]
) => {
  const inserts = body.filter(({ sql }) => LEDGER_INSERT.test(collapse(sql)))
  expect(inserts, '应当恰好一条流水 INSERT').toHaveLength(1)
  expect(insertedRows(inserts[0])).toEqual(
    rows.map((row) => ({ ...row, created: expect.any(String) }))
  )
}

beforeEach(() => {
  recorder.reset()
})

const GUARDED = [
  {
    name: 'claimCheckIn',
    run: (tx: KunTx) => claimCheckIn(tx, UID),
    guards: ['id', 'daily_check_in'],
    entry: { delta: 5, reason: 'check_in' }
  },
  {
    name: 'spendOnRename',
    run: (tx: KunTx) => spendOnRename(tx, UID, 'kun'),
    guards: ['id', 'moemoepoint', 'name'],
    entry: { delta: -30, reason: 'rename' }
  },
  {
    name: 'spendOnConversation',
    run: (tx: KunTx) => spendOnConversation(tx, UID),
    guards: ['id', 'moemoepoint'],
    entry: { delta: -10, reason: 'conversation' }
  },
  {
    name: 'spendOnShopOrder',
    run: (tx: KunTx) => spendOnShopOrder(tx, UID, 37),
    guards: ['id', 'moemoepoint'],
    entry: { delta: -37, reason: 'shop_purchase' }
  }
]

describe('有守卫的写者: 平铺 WHERE 的条件 UPDATE, 命中才记流水', () => {
  it.each(GUARDED)(
    '$name: 条件 UPDATE 之后在同一个事务里写一行流水',
    async ({ run, guards, entry }) => {
      await inTransaction(run)

      const statements = recorder.take()
      expect(dataStatements(statements)).toHaveLength(2)
      expectFlatConditionalUpdate(statements, { table: 'user', guards })
      const body = expectSameClientTransaction(statements, [
        USER_UPDATE,
        LEDGER_INSERT
      ])
      expectLedgerInsert(body, [{ user_id: UID, ...entry }])
    }
  )

  it.each(GUARDED)('$name: UPDATE 影响 0 行时不写流水', async ({ run }) => {
    recorder.reply(USER_UPDATE, { rowCount: 0 })

    await inTransaction(run)

    expect(recorder.take().map(({ sql }) => sql.split(' ')[0])).toEqual([
      'BEGIN',
      'UPDATE',
      'COMMIT'
    ])
  })

  it('商店扣费: 守卫是「moemoepoint >= 价格」, 扣的也是价格, 只有一条 UPDATE', async () => {
    await inTransaction((tx) => spendOnShopOrder(tx, UID, 37))

    const update = expectFlatConditionalUpdate(recorder.take(), {
      table: 'user',
      guards: ['id', 'moemoepoint']
    })
    const sql = collapse(update.sql)
    const bound = (pattern: RegExp) => {
      const index = pattern.exec(sql)?.[1]
      expect(index, `没有找到 ${pattern}`).toBeDefined()
      return update.values[Number(index) - 1]
    }
    expect(bound(/"user"\."moemoepoint" >= \$(\d+)/)).toBe(37)
    expect(
      bound(/SET "moemoepoint" = \("public"\."user"\."moemoepoint" - \$(\d+)\)/)
    ).toBe(37)
  })
})

describe('无守卫的写者: 余额 UPDATE 之后同一个事务里一条流水 INSERT', () => {
  it.each([
    {
      name: 'creditPoints resource_publish',
      run: (tx: KunTx) => creditPoints(tx, UID, 'resource_publish'),
      rows: [{ user_id: UID, delta: 3, reason: 'resource_publish' }]
    },
    {
      name: 'creditPoints like_received',
      run: (tx: KunTx) => creditPoints(tx, UID, 'like_received'),
      rows: [{ user_id: UID, delta: 1, reason: 'like_received' }]
    },
    {
      name: 'creditGalgamePublish',
      run: (tx: KunTx) => creditGalgamePublish(tx, UID),
      rows: [{ user_id: UID, delta: 3, reason: 'galgame_publish' }]
    },
    {
      // 两个作者两条 UPDATE, 流水在它们之后一次写入, 一个作者一行
      name: 'revokeCredits',
      run: (tx: KunTx) => revokeCredits(tx, 'resource_publish', [9, 7, 7]),
      rows: [
        { user_id: 7, delta: -6, reason: 'resource_publish_revoked' },
        { user_id: 9, delta: -3, reason: 'resource_publish_revoked' }
      ]
    }
  ])('$name', async ({ run, rows }) => {
    recorder.reply(USER_UPDATE, ...rows.map(() => ({ rows: [anyUserRow()] })))

    await inTransaction(run)

    const statements = recorder.take()
    expect(dataStatements(statements)).toHaveLength(rows.length + 1)
    const body = expectSameClientTransaction(statements, [
      ...rows.map(() => USER_UPDATE),
      LEDGER_INSERT
    ])
    expectLedgerInsert(body, rows)
  })

  it('adjustPoints: 返回 RETURNING 读回的余额, 流水记差值', async () => {
    recorder.reply(USER_UPDATE, { rows: [{ id: UID, moemoepoint: -4 }] })

    await expect(
      inTransaction((tx) => adjustPoints(tx, UID, -24))
    ).resolves.toBe(-4)

    const statements = recorder.take()
    expect(dataStatements(statements)).toHaveLength(2)
    const body = expectSameClientTransaction(statements, [
      USER_UPDATE,
      LEDGER_INSERT
    ])
    expectLedgerInsert(body, [
      { user_id: UID, delta: -24, reason: 'admin_adjust' }
    ])
  })
})

describe('取消点赞: 先扣余额, 再在同一个事务里抵消或记流水', () => {
  const unlike = () =>
    inTransaction((tx) => reverseCredit(tx, UID, 'like_received'))

  beforeEach(() => {
    recorder.reply(USER_UPDATE, { rows: [anyUserRow()] })
  })

  it('有近期的「被点赞」: 按 id 倒序取一行, 按主键删掉, 没有 INSERT', async () => {
    recorder.reply(LEDGER_SELECT, { rows: [{ id: 31, created: new Date() }] })
    recorder.reply(LEDGER_DELETE, { rows: [{ id: 31 }] })

    await unlike()

    const statements = recorder.take()
    expect(dataStatements(statements)).toHaveLength(3)
    const [, select, removal] = expectSameClientTransaction(statements, [
      USER_UPDATE,
      LEDGER_SELECT,
      LEDGER_DELETE
    ])
    const sql = collapse(select.sql)
    expect(sql).toMatch(/ ORDER BY "public"\."point_ledger"\."id" DESC LIMIT /)
    expect(sql).not.toMatch(/"created" [<>]/)
    expect(select.values.slice(0, 3)).toEqual([UID, 'like_received', 1])
    expect(collapse(removal.sql)).toMatch(
      /WHERE \("public"\."point_ledger"\."id" = \$1/
    )
    expect(removal.values[0]).toBe(31)
  })

  it('没有可抵消的: 记一行「被取消点赞」', async () => {
    await unlike()

    const statements = recorder.take()
    expect(dataStatements(statements)).toHaveLength(3)
    const body = expectSameClientTransaction(statements, [
      USER_UPDATE,
      LEDGER_SELECT,
      LEDGER_INSERT
    ])
    expectLedgerInsert(body, [
      { user_id: UID, delta: -1, reason: 'like_revoked' }
    ])
  })
})

describe('只收事务客户端', () => {
  it.each([
    ['creditPoints', (db: KunTx) => creditPoints(db, UID, 'like_received')],
    ['reverseCredit', (db: KunTx) => reverseCredit(db, UID, 'like_received')],
    ['creditGalgamePublish', (db: KunTx) => creditGalgamePublish(db, UID)],
    ['claimCheckIn', (db: KunTx) => claimCheckIn(db, UID)],
    ['spendOnRename', (db: KunTx) => spendOnRename(db, UID, 'kun')],
    ['spendOnConversation', (db: KunTx) => spendOnConversation(db, UID)],
    ['spendOnShopOrder', (db: KunTx) => spendOnShopOrder(db, UID, 37)],
    ['adjustPoints', (db: KunTx) => adjustPoints(db, UID, -24)],
    [
      'revokeCredits',
      (db: KunTx) => revokeCredits(db, 'resource_publish', [UID])
    ]
  ] as const)(
    '%s: 在顶层客户端上调用直接抛错, 一条语句都不发',
    async (_name, run) => {
      await expect(run(recorder.prisma)).rejects.toThrow('事务客户端')
      expect(() => recorder.take()).toThrow('没有录到任何语句')
    }
  )
})
