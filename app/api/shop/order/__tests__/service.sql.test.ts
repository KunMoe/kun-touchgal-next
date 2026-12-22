import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pgErrors } from '~/prisma/__tests__/support/pgErrorFixtures'
import {
  dataStatements,
  expectFlatConditionalUpdate,
  expectSameClientTransaction
} from '~/prisma/__tests__/support/sqlShape'
import type { RecordedStatement } from '~/prisma/__tests__/support/sqlRecorder'

// 商店的购买与读依赖的编译器输出, 不连库 (库拿到这些语句之后怎么执行, 由 service.db.test.ts
// 在真 PostgreSQL 上守护)。这里钉的是:
// - 购买的语句先后: 扣点是事务的第一条语句, 之后读商品、数限购、认领码、写订单, 全在同一条
//   连接的同一个事务里 (LOCK_PROTOCOL 规则 G)
// - 对商品行不取任何显式锁: 后台改商品取的是 NKU, 购买一侧若对它取 FU 就会与之互等
// - 认领码的原生 SQL 带 SKIP LOCKED, 时间是绑定的参数 (UTC 墙钟), 不是库的 now()
// - 库存与访客用量各是一条按 offer_id 的 GROUP BY, 只聚合列出来的商品 (关系 _count 会被
//   编译成整表的 GROUP BY)
// - 订单列表按 user_id 过滤, 码由显式 select 取回 (它在全局 omit 里)

const recorder = await vi.hoisted(async () =>
  (await import('~/prisma/__tests__/support/sqlRecorder')).createSqlRecorder()
)

vi.mock('~/prisma/index', () => recorder.module)

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: vi.fn()
}))

import { listShopOrders, purchaseShopOffer } from '~/app/api/shop/order/service'
import { getShopPageData } from '~/app/api/shop/_offers'

const UID = 1
const NOW = new Date('2026-11-20T01:02:03.004Z')
// adapter 发给驱动的形态: 不带偏移的 UTC 墙钟
const NOW_WALL = '2026-11-20 01:02:03.004'
// 2026-11-20 所在站点月 (UTC+8) 的 1 日 0 点
const MONTH_START_WALL = '2026-10-31 16:00:00'
const REQUEST_KEY = '0f6c1b7e-3a52-4c1e-9d0b-6a1f2e3d4c5b'

const offerRow = {
  id: 5,
  title: '一年会员兑换码',
  description: '',
  price: 100,
  limit_quantity: 1,
  limit_period: 'month',
  on_sale: true
}

const collapse = (sql: string) => sql.replace(/\s+/g, ' ').trim()

const touches = (table: string) => (statement: RecordedStatement) =>
  collapse(statement.sql).includes(`"public"."${table}"`) ||
  new RegExp(`\\b${table}\\b`).test(statement.sql)

const OFFER_READ = /FROM "public"\."shop_offer"/
const LIMIT_COUNT =
  /^SELECT COUNT\(\*\) AS "_count\$_all" FROM \(SELECT "public"\."shop_order"/
const CLAIM = /^WITH picked AS \(/
const ORDER_INSERT = /^INSERT INTO "public"\."shop_order"/
const ORDER_BY_ID =
  /FROM "public"\."shop_order" WHERE "public"\."shop_order"\."id" = \$1/
const ORDER_BY_KEY = /"public"\."shop_order"\."request_key" = \$2/
// 关系的读回: 单个父行时是 = $1, 一批时是 IN (…)
const OFFER_RELATION =
  /FROM "public"\."shop_offer" WHERE "public"\."shop_offer"\."id" (= \$1|IN \()[^)]*\)? ?OFFSET/
const CODE_RELATION =
  /FROM "public"\."shop_code" WHERE "public"\."shop_code"\."id" (= \$1|IN \()/

// 走通一次成交要预置的结果: 事务外与事务里各读一次商品、限购计数、认领到的码、订单写入后的
// 读回与两条关系 (商品名、码)
const replySuccessfulPurchase = () => {
  recorder.reply(OFFER_RELATION, { rows: [{ id: 5, title: offerRow.title }] })
  recorder.reply(OFFER_READ, { rows: [offerRow] }, { rows: [offerRow] })
  recorder.reply(LIMIT_COUNT, { rows: [{ _count$_all: 0 }] })
  recorder.reply(CLAIM, { rows: [{ id: 77 }] })
  recorder.reply(ORDER_INSERT, { rows: [{ id: 9 }] })
  recorder.reply(ORDER_BY_ID, {
    rows: [{ id: 9, price: 100, offer_id: 5, created: NOW, code_id: 77 }]
  })
  recorder.reply(CODE_RELATION, {
    rows: [{ id: 77, code: 'CODE-77', expires_at: null }]
  })
}

beforeEach(() => {
  recorder.reset()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('purchaseShopOffer 发出的 SQL', () => {
  const purchase = () =>
    purchaseShopOffer({ offerId: 5, price: 100, requestKey: REQUEST_KEY }, UID)

  it('扣点是事务的第一条语句, 之后读商品 → 数限购 → 认领码 → 写订单, 同一条连接', async () => {
    replySuccessfulPurchase()

    await expect(purchase()).resolves.toMatchObject({
      order: { id: 9, code: 'CODE-77' },
      replayed: false
    })

    const statements = recorder.take()
    const body = expectSameClientTransaction(statements, [
      /^UPDATE "public"\."user"/,
      /^INSERT INTO "public"\."point_ledger"/,
      OFFER_READ,
      LIMIT_COUNT,
      CLAIM,
      ORDER_INSERT
    ])
    expect(collapse(body[0].sql)).toMatch(/^UPDATE "public"\."user"/)
    expectFlatConditionalUpdate(statements, {
      table: 'user',
      guards: ['id', 'moemoepoint']
    })
  })

  it('对商品行不取显式锁; 全程只有认领码这一处行锁, 且是 SKIP LOCKED', async () => {
    replySuccessfulPurchase()
    await purchase()

    const statements = recorder.take()
    const locking = statements.filter(({ sql }) =>
      /\bFOR (NO KEY UPDATE|UPDATE|KEY SHARE|SHARE)\b/i.test(sql)
    )
    expect(locking.filter(touches('shop_offer'))).toEqual([])
    expect(locking.map(({ sql }) => collapse(sql))).toEqual([
      expect.stringMatching(/^WITH picked AS \(.*FOR UPDATE SKIP LOCKED \)/)
    ])
  })

  it('认领码: 时间是绑定的参数 (UTC 墙钟), 不是 now(); 订单的 created 取同一个时刻', async () => {
    replySuccessfulPurchase()
    await purchase()

    const statements = recorder.take()
    const [claim] = statements.filter(({ sql }) => CLAIM.test(collapse(sql)))
    expect(claim.inTransaction).toBe(true)
    expect(collapse(claim.sql)).not.toMatch(/now\(\)|CURRENT_TIMESTAMP/i)
    // offer_id、过期判定的时刻、写进 claimed_at 的时刻
    expect(claim.values).toEqual([5, NOW_WALL, NOW_WALL])

    const [insert] = statements.filter(({ sql }) =>
      ORDER_INSERT.test(collapse(sql))
    )
    const columns = /\(([^)]*)\) VALUES/
      .exec(collapse(insert.sql))![1]
      .split(',')
      .map((column) => column.replaceAll('"', ''))
    const bound = Object.fromEntries(
      columns.map((column, i) => [column, insert.values[i]])
    )
    expect(bound).toEqual({
      price: 100,
      request_key: REQUEST_KEY,
      user_id: UID,
      offer_id: 5,
      code_id: 77,
      created: NOW_WALL
    })
  })

  it('每月限购: 计数带站点月起点的下界', async () => {
    replySuccessfulPurchase()
    await purchase()

    const [count] = recorder
      .take()
      .filter(({ sql }) => LIMIT_COUNT.test(collapse(sql)))
    expect(collapse(count.sql)).toMatch(
      /"user_id" = \$1 AND "public"\."shop_order"\."offer_id" = \$2 AND "public"\."shop_order"\."created" >= \$3/
    )
    expect(count.values.slice(0, 3)).toEqual([UID, 5, MONTH_START_WALL])
  })

  it('扣点影响 0 行: 回滚, 事务里再没有别的语句', async () => {
    recorder.reply(OFFER_READ, { rows: [offerRow] })
    recorder.reply(/^UPDATE "public"\."user"/, { rowCount: 0 })

    await expect(purchase()).resolves.toBe('萌萌点不足')

    const statements = recorder.take()
    const tx = statements.filter(({ clientId }) => clientId !== 0)
    expect(tx.map(({ sql }) => collapse(sql).split(' ')[0])).toEqual([
      'BEGIN',
      'UPDATE',
      'ROLLBACK'
    ])
    // 失败之后按幂等键回读一次 (自动提交通道上)
    expect(
      statements.filter(
        ({ sql, clientId }) =>
          clientId === 0 && ORDER_BY_KEY.test(collapse(sql))
      )
    ).toHaveLength(2)
  })

  it('认领不到码而还有被锁着的: 不加锁地读一次已提交的状态, 回滚, 不写订单', async () => {
    recorder.reply(OFFER_READ, { rows: [offerRow] }, { rows: [offerRow] })
    recorder.reply(LIMIT_COUNT, { rows: [{ _count$_all: 0 }] })
    recorder.reply(CLAIM, { rows: [] })
    recorder.reply(/FROM "public"\."shop_code" WHERE/, { rows: [{ id: 78 }] })

    await expect(purchase()).resolves.toBe('库存紧张, 请稍后重试')

    const statements = recorder.take()
    const sent = statements.map(({ sql }) => collapse(sql))
    expect(sent).toContain('ROLLBACK')
    expect(sent).not.toContain('COMMIT')
    expect(sent.filter((sql) => ORDER_INSERT.test(sql))).toEqual([])
    const [probe] = statements.filter(
      ({ sql }) =>
        /^SELECT .* FROM "public"\."shop_code" WHERE/.test(collapse(sql)) &&
        !CLAIM.test(collapse(sql))
    )
    expect(probe.inTransaction).toBe(true)
    expect(collapse(probe.sql)).not.toMatch(/\bFOR\b/)
    expect(collapse(probe.sql)).toMatch(
      /"claimed_at" IS NULL AND \("public"\."shop_code"\."expires_at" IS NULL OR "public"\."shop_code"\."expires_at" > \$\d+\)/
    )
  })

  it('撞 (user_id, request_key) 唯一索引: 驱动的 23505 被认作同一把键已成交, 回滚后按键回读作为重放返回', async () => {
    recorder.reply(OFFER_READ, { rows: [offerRow] }, { rows: [offerRow] })
    recorder.reply(LIMIT_COUNT, { rows: [{ _count$_all: 0 }] })
    recorder.reply(CLAIM, { rows: [{ id: 77 }] })
    recorder.reply(ORDER_INSERT, { error: pgErrors.uniqueViolationComposite })
    // 第一次按键读在事务之前 (还没有订单), 第二次在回滚之后
    recorder.reply(
      ORDER_BY_KEY,
      { rows: [] },
      { rows: [{ id: 3, price: 100, offer_id: 5, created: NOW, code_id: 70 }] }
    )
    recorder.reply(OFFER_RELATION, {
      rows: [offerRow]
    })
    recorder.reply(CODE_RELATION, {
      rows: [{ id: 70, code: 'CODE-70', expires_at: null }]
    })

    await expect(purchase()).resolves.toMatchObject({
      order: { id: 3, code: 'CODE-70' },
      replayed: true
    })

    const sent = recorder.take().map(({ sql }) => collapse(sql).split(' ')[0])
    expect(sent).toContain('ROLLBACK')
    expect(sent).not.toContain('COMMIT')
  })
})

describe('读', () => {
  it('订单列表按 user_id 过滤、id 降序分页; 码由显式 select 取回', async () => {
    recorder.reply(
      /^SELECT .* FROM "public"\."shop_order" WHERE "public"\."shop_order"\."user_id" = \$1 ORDER BY/,
      {
        rows: [{ id: 9, price: 100, offer_id: 5, created: NOW, code_id: 77 }]
      }
    )
    recorder.reply(/^SELECT COUNT\(\*\)/, { rows: [{ _count$_all: 11 }] })
    recorder.reply(OFFER_RELATION, {
      rows: [{ id: 5, title: '一年会员兑换码' }]
    })
    recorder.reply(CODE_RELATION, {
      rows: [{ id: 77, code: 'CODE-77', expires_at: null }]
    })

    await expect(listShopOrders({ page: 2, limit: 10 }, UID)).resolves.toEqual({
      orders: [
        {
          id: 9,
          offerId: 5,
          offerTitle: '一年会员兑换码',
          price: 100,
          code: 'CODE-77',
          codeExpiresAt: null,
          created: NOW.toISOString()
        }
      ],
      total: 11
    })

    const statements = dataStatements(recorder.take())
    const onOrders = statements.filter(({ sql }) =>
      /^SELECT .*FROM (\(SELECT .* FROM )?"public"\."shop_order"/.test(
        collapse(sql)
      )
    )
    expect(onOrders).toHaveLength(2)
    for (const { sql, values } of onOrders) {
      expect(collapse(sql)).toMatch(
        /WHERE "public"\."shop_order"\."user_id" = \$1\b/
      )
      expect(values[0]).toBe(UID)
    }
    const [page] = onOrders.filter(({ sql }) => /ORDER BY/.test(sql))
    expect(collapse(page.sql)).toMatch(
      /ORDER BY "public"\."shop_order"\."id" DESC LIMIT \$2 OFFSET \$3$/
    )
    expect(page.values.slice(1).map(Number)).toEqual([10, 10])
    const [codes] = statements.filter(({ sql }) =>
      /FROM "public"\."shop_code"/.test(sql)
    )
    expect(collapse(codes.sql)).toMatch(/"public"\."shop_code"\."code"/)
  })

  const offerRows = [
    { ...offerRow, id: 5, limit_period: 'month' },
    { ...offerRow, id: 6, limit_quantity: 0, limit_period: 'lifetime' }
  ]

  it('商店页: 在售商品按 id 升序; 库存是一条只聚合这几个商品的 GROUP BY', async () => {
    recorder.reply(OFFER_READ, { rows: offerRows })

    await getShopPageData(null)

    const statements = dataStatements(recorder.take())
    const [offers] = statements.filter(({ sql }) => OFFER_READ.test(sql))
    expect(collapse(offers.sql)).toMatch(
      /WHERE "public"\."shop_offer"\."on_sale" = \$1 ORDER BY "public"\."shop_offer"\."id" ASC/
    )
    expect(offers.values[0]).toBe(true)

    const onCodes = statements.filter(touches('shop_code'))
    expect(onCodes).toHaveLength(1)
    const stock = collapse(onCodes[0].sql)
    expect(stock).toMatch(
      /^SELECT COUNT\(\*\) AS "_count\$_all", "public"\."shop_code"\."offer_id" FROM "public"\."shop_code" WHERE /
    )
    expect(stock).not.toMatch(/\bJOIN\b|\(SELECT /)
    expect(stock).toMatch(
      /"public"\."shop_code"\."offer_id" IN \(\$1,\$2\) AND "public"\."shop_code"\."claimed_at" IS NULL AND \("public"\."shop_code"\."expires_at" IS NULL OR "public"\."shop_code"\."expires_at" > \$3\)/
    )
    expect(stock).toMatch(/GROUP BY "public"\."shop_code"\."offer_id"/)
    expect(onCodes[0].values.slice(0, 3)).toEqual([5, 6, NOW_WALL])

    // 游客不查用量, 也不查余额
    expect(statements.filter(touches('shop_order'))).toEqual([])
    expect(statements.filter(touches('user'))).toEqual([])
  })

  it('访客余额: 按主键只读 moemoepoint 一列, 带上开始查询的时刻', async () => {
    recorder.reply(OFFER_READ, { rows: offerRows })
    recorder.reply(/FROM "public"\."user"/, {
      rows: [{ id: UID, moemoepoint: 100 }]
    })

    await expect(getShopPageData(UID)).resolves.toMatchObject({
      balance: { uid: UID, moemoepoint: 100, asOf: NOW.getTime() }
    })

    const onUser = dataStatements(recorder.take()).filter(({ sql }) =>
      /FROM "public"\."user"/.test(sql)
    )
    expect(onUser).toHaveLength(1)
    expect(collapse(onUser[0].sql)).toMatch(
      /^SELECT (?:"public"\."user"\."id", )?"public"\."user"\."moemoepoint" FROM "public"\."user" WHERE \(?"public"\."user"\."id" = \$1/
    )
    expect(onUser[0].values[0]).toBe(UID)
  })

  it('访客用量: 一条按 offer_id 的 GROUP BY, 每月限购的那一支带站点月下界, 另一支不带', async () => {
    recorder.reply(OFFER_READ, { rows: offerRows })

    await getShopPageData(UID)

    const onOrders = dataStatements(recorder.take()).filter(
      touches('shop_order')
    )
    expect(onOrders).toHaveLength(1)
    const usage = collapse(onOrders[0].sql)
    expect(usage).toMatch(
      /^SELECT COUNT\(\*\) AS "_count\$_all", "public"\."shop_order"\."offer_id" FROM "public"\."shop_order" WHERE \("public"\."shop_order"\."user_id" = \$1 AND /
    )
    expect(usage).not.toMatch(/\bJOIN\b|\(SELECT /)
    expect(usage).toMatch(
      /\("public"\."shop_order"\."offer_id" IN \(\$2\) AND "public"\."shop_order"\."created" >= \$3\) OR "public"\."shop_order"\."offer_id" IN \(\$4\)/
    )
    expect(usage).toMatch(/GROUP BY "public"\."shop_order"\."offer_id"/)
    expect(onOrders[0].values.slice(0, 4)).toEqual([
      UID,
      5,
      MONTH_START_WALL,
      6
    ])
  })
})
