import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '~/prisma/generated/prisma/client'
import { SHOP_MESSAGE } from '~/constants/shop'

// 购买的业务分支 (mock 掉库与扣点)。语句真正发成什么样由 service.sql.test.ts 钉住, 并发下的
// 结果由 service.db.test.ts 在真库上守护: mock 的 prisma 证明不了查询真的发出去了

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)

const { spendMock, invalidateMock, timeline } = vi.hoisted(() => ({
  spendMock: vi.fn(),
  invalidateMock: vi.fn(),
  // 扣点与会话失效发生时, 事务处在什么阶段
  timeline: [] as string[]
}))

vi.mock('~/prisma/index', () => rec.module)
vi.mock('~/server/points/account', () => ({ spendOnShopOrder: spendMock }))
vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: invalidateMock
}))

import { listShopOrders, purchaseShopOffer } from '~/app/api/shop/order/service'

const UID = 4
const NOW = new Date('2026-11-20T01:02:03.004Z')
// 2026-11-20 所在站点月 (UTC+8) 的 1 日 0 点
const MONTH_START = new Date('2026-10-31T16:00:00.000Z')
const KEY = '0f6c1b7e-3a52-4c1e-9d0b-6a1f2e3d4c5b'
const input = { offerId: 5, price: 100, requestKey: KEY }

const offerRow = (patch: Record<string, unknown> = {}) => ({
  id: 5,
  title: '一年会员兑换码',
  description: '说明',
  price: 100,
  limit_quantity: 0,
  limit_period: 'lifetime',
  on_sale: true,
  ...patch
})

const orderRow = (patch: Record<string, unknown> = {}) => ({
  id: 9,
  price: 100,
  offer_id: 5,
  created: NOW,
  offer: offerRow(),
  code: { code: 'CODE-77', expires_at: new Date('2027-01-01T15:59:59.999Z') },
  ...patch
})

const orderView = {
  id: 9,
  offerId: 5,
  offerTitle: '一年会员兑换码',
  price: 100,
  code: 'CODE-77',
  codeExpiresAt: '2027-01-01T15:59:59.999Z',
  created: NOW.toISOString()
}

// 成交之后现读的余额
const balanceView = { uid: UID, moemoepoint: 20, asOf: NOW.getTime() }

const CLAIM = /FOR UPDATE SKIP LOCKED/

// 一次成交的默认场景: 按键查不到订单, 商品在售、价格对得上, 扣点成功, 领到 77 号码。
// 按键读的结果按先后排队: 第一个给快路径, 第二个给失败之后的回读
type OfferRow = ReturnType<typeof offerRow>
type OrderRow = ReturnType<typeof orderRow>

const seed = ({
  offer = offerRow(),
  byKey = [null, null]
}: { offer?: OfferRow | null; byKey?: Array<OrderRow | null> } = {}) => {
  const keyReads = [...byKey]
  rec.on('shop_order.findUnique', () => keyReads.shift() ?? null)
  rec.on('shop_offer.findUnique', offer)
  rec.on('shop_order.count', 0)
  rec.onRaw(CLAIM, [{ id: 77 }])
  rec.on('shop_code.findFirst', null)
  rec.on('shop_order.create', orderRow())
  rec.on('shop_code.groupBy', [{ offer_id: 5, _count: { _all: 2 } }])
  rec.on('shop_order.groupBy', [{ offer_id: 5, _count: { _all: 1 } }])
  rec.on('user.findUnique', { moemoepoint: 20 })
}

const attempt = () => {
  expect(rec.attempts).toHaveLength(1)
  return rec.attempts[0]
}

const outsideLabels = () => rec.outside.map(({ label }) => label)

beforeEach(() => {
  rec.reset()
  vi.resetAllMocks()
  timeline.length = 0
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  spendMock.mockImplementation(async () => {
    timeline.push(`spend@${rec.labels().length}`)
    return true
  })
  invalidateMock.mockImplementation(async () => {
    timeline.push(
      `invalidate:${rec.attempts.at(-1)?.committed ? 'committed' : 'no-commit'}`
    )
  })
  seed()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('purchaseShopOffer 成交', () => {
  it('扣点是事务的第一条语句, 之后 读商品 → 认领码 → 写订单; 提交之后失效会话一次, 再读库存、用量与余额', async () => {
    await expect(purchaseShopOffer(input, UID)).resolves.toEqual({
      order: orderView,
      offer: {
        id: 5,
        title: '一年会员兑换码',
        description: '说明',
        price: 100,
        stock: 2,
        limitQuantity: 0,
        limitPeriod: 'lifetime',
        viewerUsed: 1
      },
      balance: balanceView,
      replayed: false
    })

    const { committed, statements } = attempt()
    expect(committed).toBe(true)
    expect(spendMock).toHaveBeenCalledTimes(1)
    const [client, uid, price] = spendMock.mock.calls[0]
    expect([uid, price]).toEqual([UID, 100])
    // 扣点拿到的是事务客户端, 不是顶层 prisma
    expect(client).not.toBe(rec.module.prisma)
    expect(statements.map(({ label }) => label.split(':')[0])).toEqual([
      'shop_offer.findUnique',
      '$queryRaw',
      'shop_order.create'
    ])
    expect(timeline).toEqual(['spend@0', 'invalidate:committed'])
    expect(invalidateMock).toHaveBeenCalledWith(UID)
    // 事务外: 快路径按键查一次、快速失败读一次商品, 提交之后读库存、用量与余额; 成交了就不再按键回读
    expect(outsideLabels()).toEqual([
      'shop_order.findUnique',
      'shop_offer.findUnique',
      'shop_code.groupBy',
      'shop_order.groupBy',
      'user.findUnique'
    ])
  })

  it('认领码绑定的是同一个 JS 时刻, 订单的 created 也取它', async () => {
    await purchaseShopOffer(input, UID)

    const [claim] = attempt().statements.filter(({ label }) =>
      CLAIM.test(label)
    )
    expect(claim.args).toEqual([5, NOW, NOW])
    expect(rec.argsOf('shop_order.create')).toEqual([
      {
        data: {
          price: 100,
          request_key: KEY,
          user_id: UID,
          offer_id: 5,
          code_id: 77,
          created: NOW
        },
        select: expect.objectContaining({
          code: { select: { code: true, expires_at: true } }
        })
      }
    ])
  })

  it.each([
    { limit_period: 'lifetime', window: {} },
    { limit_period: 'month', window: { created: { gte: MONTH_START } } },
    // 认不出的周期按每人累计算 (更严的那一种)
    { limit_period: 'weekly', window: {} }
  ])(
    '有限购 ($limit_period): 认领之前数本周期内这个人对这个商品的订单',
    async ({ limit_period, window }) => {
      seed({ offer: offerRow({ limit_quantity: 2, limit_period }) })

      await expect(purchaseShopOffer(input, UID)).resolves.toMatchObject({
        replayed: false
      })

      expect(rec.labels().map((label) => label.split(':')[0])).toEqual([
        'shop_offer.findUnique',
        'shop_order.count',
        '$queryRaw',
        'shop_order.create'
      ])
      expect(rec.argsOf('shop_order.count')).toEqual([
        { where: { user_id: UID, offer_id: 5, ...window } }
      ])
    }
  )

  it('失效会话失败: 以异常逃逸 (此时点已扣、码已发), 不被当成业务失败', async () => {
    invalidateMock.mockRejectedValue(new Error('redis down'))

    await expect(purchaseShopOffer(input, UID)).rejects.toThrow('redis down')
    expect(attempt().committed).toBe(true)
  })
})

describe('purchaseShopOffer 幂等键的快路径', () => {
  it('这把键已经成交过、商品相同: 原样返回原订单, 不开事务、不扣点, 失效会话一次', async () => {
    seed({ byKey: [orderRow()] })

    await expect(purchaseShopOffer(input, UID)).resolves.toEqual({
      order: orderView,
      offer: expect.objectContaining({ id: 5, stock: 2, viewerUsed: 1 }),
      balance: balanceView,
      replayed: true
    })
    expect(rec.attempts).toEqual([])
    expect(spendMock).not.toHaveBeenCalled()
    expect(invalidateMock).toHaveBeenCalledTimes(1)
    expect(invalidateMock).toHaveBeenCalledWith(UID)
    // 重放不经过快速失败: 商品此刻下架了也照样返回原订单
    expect(outsideLabels()).not.toContain('shop_offer.findUnique')
  })

  it('重放不看商品当前是否在售', async () => {
    seed({
      byKey: [orderRow({ offer: offerRow({ on_sale: false, price: 999 }) })]
    })

    await expect(purchaseShopOffer(input, UID)).resolves.toMatchObject({
      replayed: true,
      order: { id: 9 }
    })
  })

  it('这把键成交的是别的商品: 页面已更新, 不返回那一单的码, 不失效会话', async () => {
    seed({ byKey: [orderRow({ offer_id: 6 })] })

    await expect(purchaseShopOffer(input, UID)).resolves.toBe(
      SHOP_MESSAGE.stale
    )
    expect(rec.attempts).toEqual([])
    expect(invalidateMock).not.toHaveBeenCalled()
  })
})

describe('purchaseShopOffer 事务外的快速失败', () => {
  it.each([
    { name: '商品不存在', offer: null, message: SHOP_MESSAGE.unavailable },
    {
      name: '商品已下架',
      offer: offerRow({ on_sale: false }),
      message: SHOP_MESSAGE.unavailable
    },
    {
      name: '价格不等',
      offer: offerRow({ price: 120 }),
      message: SHOP_MESSAGE.priceChanged
    }
  ])('$name → $message, 不开事务、不扣点', async ({ offer, message }) => {
    seed({ offer })

    await expect(purchaseShopOffer(input, UID)).resolves.toBe(message)
    expect(rec.attempts).toEqual([])
    expect(spendMock).not.toHaveBeenCalled()
    expect(invalidateMock).not.toHaveBeenCalled()
  })
})

describe('purchaseShopOffer 事务里的失败: 回滚, 不失效会话, 按键回读一次', () => {
  const expectRolledBack = () => {
    const { committed, rolledBack } = attempt()
    expect({ committed, rolledBack }).toEqual({
      committed: false,
      rolledBack: true
    })
    expect(invalidateMock).not.toHaveBeenCalled()
    // 快路径一次, 失败之后一次
    expect(
      outsideLabels().filter((label) => label === 'shop_order.findUnique')
    ).toHaveLength(2)
  }

  it('余额不足: 扣点之后一条语句都不发', async () => {
    spendMock.mockResolvedValue(false)

    await expect(purchaseShopOffer(input, UID)).resolves.toBe(
      SHOP_MESSAGE.insufficient
    )
    expect(rec.labels()).toEqual([])
    expectRolledBack()
  })

  it('扣点抛错 (价格不是正整数一类): 原样逃逸, 不回读', async () => {
    spendMock.mockRejectedValue(
      new Error('[points] 商店扣费的价格必须是正整数')
    )

    await expect(purchaseShopOffer(input, UID)).rejects.toThrow('正整数')
    expect(rec.labels()).toEqual([])
    expect(
      outsideLabels().filter((label) => label === 'shop_order.findUnique')
    ).toHaveLength(1)
  })

  // 事务外读到的是旧状态 (在售、旧价), 扣点之后读到的是新的
  it.each([
    { name: '商品已删除', current: null, message: SHOP_MESSAGE.unavailable },
    {
      name: '刚被下架',
      current: offerRow({ on_sale: false }),
      message: SHOP_MESSAGE.unavailable
    },
    {
      name: '刚改了价',
      current: offerRow({ price: 120 }),
      message: SHOP_MESSAGE.priceChanged
    }
  ])(
    '扣点之后读商品: $name → $message, 不数限购、不认领',
    async ({ current, message }) => {
      const reads = [offerRow(), current]
      rec.on('shop_offer.findUnique', () => reads.shift())

      await expect(purchaseShopOffer(input, UID)).resolves.toBe(message)
      expect(rec.labels()).toEqual(['shop_offer.findUnique'])
      expectRolledBack()
    }
  )

  it('已达限购: 不认领码', async () => {
    seed({ offer: offerRow({ limit_quantity: 2 }) })
    rec.on('shop_order.count', 2)

    await expect(purchaseShopOffer(input, UID)).resolves.toBe(
      SHOP_MESSAGE.limitReached
    )
    expect(rec.labels()).toEqual(['shop_offer.findUnique', 'shop_order.count'])
    expectRolledBack()
  })

  it.each([
    {
      name: '还有被在途购买锁着的码',
      waiting: { id: 78 },
      message: SHOP_MESSAGE.busy
    },
    { name: '真卖完了', waiting: null, message: SHOP_MESSAGE.soldOut }
  ])('认领不到码, $name → $message, 不写订单', async ({ waiting, message }) => {
    rec.onRaw(CLAIM, [])
    rec.on('shop_code.findFirst', waiting)

    await expect(purchaseShopOffer(input, UID)).resolves.toBe(message)
    expect(rec.labels().map((label) => label.split(':')[0])).toEqual([
      'shop_offer.findUnique',
      '$queryRaw',
      'shop_code.findFirst'
    ])
    // 「还有没有」与库存同一个口径: 没卖出、没过期
    expect(rec.argsOf('shop_code.findFirst')).toEqual([
      {
        where: {
          offer_id: 5,
          claimed_at: null,
          OR: [{ expires_at: null }, { expires_at: { gt: NOW } }]
        },
        select: { id: true }
      }
    ])
    expectRolledBack()
  })

  it('撞唯一索引且按键查不到订单: 页面已更新', async () => {
    rec.on('shop_order.create', () => {
      throw new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test'
      })
    })

    await expect(purchaseShopOffer(input, UID)).resolves.toBe(
      SHOP_MESSAGE.stale
    )
    expectRolledBack()
  })

  it('不是违例的异常原样逃逸, 不回读也不失效会话', async () => {
    rec.on('shop_order.create', () => {
      throw new Error('connection reset')
    })

    await expect(purchaseShopOffer(input, UID)).rejects.toThrow(
      'connection reset'
    )
    expect(attempt().rolledBack).toBe(true)
    expect(invalidateMock).not.toHaveBeenCalled()
  })
})

// 同一把键的并发请求: 先到的那个成交了, 后到的在事务里因各种原因失败, 但这把键其实已经成交
describe('purchaseShopOffer 失败之后按键回读到订单: 作为重放返回', () => {
  const duplicate = () =>
    new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002',
      clientVersion: 'test'
    })

  it.each([
    {
      name: '余额已被先到的那一单扣过 (不足)',
      arrange: () => spendMock.mockResolvedValue(false)
    },
    {
      name: '先到的那一单占满了限购',
      arrange: () => {
        rec.on('shop_offer.findUnique', offerRow({ limit_quantity: 1 }))
        rec.on('shop_order.count', 1)
      }
    },
    {
      name: '撞 (user_id, request_key) 唯一索引',
      arrange: () =>
        rec.on('shop_order.create', () => {
          throw duplicate()
        })
    },
    {
      name: '码被领完',
      arrange: () => rec.onRaw(CLAIM, [])
    }
  ])('$name', async ({ arrange }) => {
    seed({ byKey: [null, orderRow()] })
    arrange()

    await expect(purchaseShopOffer(input, UID)).resolves.toEqual({
      order: orderView,
      offer: expect.objectContaining({ id: 5 }),
      balance: balanceView,
      replayed: true
    })
    expect(attempt().committed).toBe(false)
    // 失效只做一次, 在重放里 (本次事务没有提交)
    expect(timeline.filter((event) => event.startsWith('invalidate'))).toEqual([
      'invalidate:no-commit'
    ])
  })

  it('回读到的订单是别的商品的: 页面已更新', async () => {
    seed({ byKey: [null, orderRow({ offer_id: 6 })] })
    rec.on('shop_order.create', () => {
      throw duplicate()
    })

    await expect(purchaseShopOffer(input, UID)).resolves.toBe(
      SHOP_MESSAGE.stale
    )
    expect(invalidateMock).not.toHaveBeenCalled()
  })
})

describe('listShopOrders', () => {
  it('按 user_id 过滤, id 降序分页, 列表与总数同一个 where', async () => {
    rec.on('shop_order.findMany', [orderRow()])
    rec.on('shop_order.count', 21)

    await expect(listShopOrders({ page: 3, limit: 10 }, UID)).resolves.toEqual({
      orders: [orderView],
      total: 21
    })
    const [findMany] = rec.outside
      .filter(({ label }) => label === 'shop_order.findMany')
      .map(({ args }) => args)
    expect(findMany).toMatchObject({
      where: { user_id: UID },
      orderBy: [{ id: 'desc' }],
      skip: 20,
      take: 10
    })
    const [count] = rec.outside
      .filter(({ label }) => label === 'shop_order.count')
      .map(({ args }) => args)
    expect(count).toEqual({ where: { user_id: UID } })
  })
})
