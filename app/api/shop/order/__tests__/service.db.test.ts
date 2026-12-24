import { randomUUID } from 'crypto'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import { SHOP_MESSAGE } from '~/constants/shop'
import { getKunSiteMonthStart } from '~/utils/time'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract
} from '~/server/db/__tests__/dbContract'
import { kunExisting } from '~/server/db/rows'
import {
  LOCK_OFFER,
  LOCK_USER,
  createShopDbHarness,
  isShopOrder
} from '~/app/api/shop/__tests__/shopDbHarness'
import type { QueryResult } from 'pg'

// 商店购买在真实 PostgreSQL 上的并发结果 (运行方式见 server/db/__tests__/dbContract.ts)。
// 语句形状由 service.sql.test.ts 钉住; 这里看的是库拿到它们之后的结果: 不超卖 (SKIP LOCKED 的
// 认领)、不重复扣点 (买家 user 行上的条件扣点 + 幂等键的唯一索引)、限购在并发下成立、过期的码
// 不卖、清理码与在途认领互不出错、删号之后卖出的码不回码池, 以及每个买家的流水对得上余额。
// 时机靠锁闸门而不是 sleep: 一条原生连接先占住某一行, 等被测的请求都排到这把锁后面
// (pg_stat_activity 里 wait_event_type = 'Lock') 再放行, 写法同私聊扣费的真库用例

// 会话缓存在 Redis 里, 与这里要看的事无关
vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: vi.fn()
}))

describe.skipIf(!dbContractUrl)('shop purchase on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let purchaseShopOffer: typeof import('~/app/api/shop/order/service').purchaseShopOffer
  let getShopPageData: typeof import('~/app/api/shop/_offers').getShopPageData
  const {
    connect,
    newUser,
    newOffer,
    addCodes,
    balanceOf,
    shopDebitsOf,
    ordersOf,
    claimedCodes,
    waitForLockWaiters,
    raceBehindLock,
    ledgerMismatches,
    cleanup
  } = createShopDbHarness(() => prisma)
  const isOrder = isShopOrder

  beforeAll(async () => {
    prisma = await openDbContract()
    ;({ purchaseShopOffer } = await import('~/app/api/shop/order/service'))
    ;({ getShopPageData } = await import('~/app/api/shop/_offers'))
  })

  afterEach(async () => {
    try {
      await expect(ledgerMismatches()).resolves.toEqual([])
    } finally {
      await cleanup()
    }
  })

  afterAll(async () => {
    await closeDbContract()
  })

  const buy = (uid: number, offerId: number, price = 10, key = randomUUID()) =>
    purchaseShopOffer({ offerId, price, requestKey: key }, uid)

  it('8 个买家抢 3 个码: 恰好 3 单、3 个不同的码、扣 3 次; 落败者余额不动; 赢家提交后再来的人买到已售罄', async () => {
    const offerId = await newOffer({ price: 10 })
    const codeIds = await addCodes(offerId, [{}, {}, {}])
    const buyers = await Promise.all(
      Array.from({ length: 8 }, () => newUser(30))
    )

    // 3 个赢家各领到一个码之后停在写订单上 (闸门), 其余 5 个认领时码全被锁着, 读到还有
    // 没卖出的码: 库存紧张。等这 5 个都结束了再放行赢家, 落败者的结果才是确定的
    const results = await raceBehindLock(
      LOCK_OFFER,
      [offerId],
      3,
      () => buyers.map((uid) => buy(uid, offerId)),
      async (pending) => {
        let done = 0
        pending.forEach((promise) => {
          void promise.finally(() => done++).catch(() => {})
        })
        for (let i = 0; done < 5; i++) {
          if (i > 150) {
            throw new Error(`3 秒内只有 ${done}/5 个落败者结束`)
          }
          await new Promise((resolve) => setTimeout(resolve, 20))
        }
      }
    )

    const winners = results.filter(isOrder)
    expect(winners).toHaveLength(3)
    expect(results.filter((result) => !isOrder(result))).toEqual(
      Array(5).fill(SHOP_MESSAGE.busy)
    )
    expect(new Set(winners.map(({ order }) => order.code)).size).toBe(3)
    expect(winners.every(({ replayed }) => !replayed)).toBe(true)

    const orders = await ordersOf(offerId)
    expect(orders).toHaveLength(3)
    expect(orders.map(({ code_id }) => code_id).sort()).toEqual(
      [...codeIds].sort()
    )
    expect(await claimedCodes(offerId)).toHaveLength(3)

    const winnerIds = new Set(orders.map(({ user_id }) => user_id))
    for (const uid of buyers) {
      const won = winnerIds.has(uid)
      expect(await balanceOf(uid)).toBe(won ? 20 : 30)
      expect(await shopDebitsOf(uid)).toBe(won ? 1 : 0)
    }

    const late = await newUser(30)
    await expect(buy(late, offerId)).resolves.toBe(SHOP_MESSAGE.soldOut)
    expect(await balanceOf(late)).toBe(30)
  })

  it('不加闸门地并发: 不超卖, 每一单一个码, 扣点次数等于订单数', async () => {
    const offerId = await newOffer({ price: 10 })
    await addCodes(offerId, [{}, {}, {}])
    const buyers = await Promise.all(
      Array.from({ length: 8 }, () => newUser(10))
    )

    const results = await Promise.all(buyers.map((uid) => buy(uid, offerId)))

    const orders = await ordersOf(offerId)
    expect(orders.length).toBeLessThanOrEqual(3)
    expect(results.filter(isOrder)).toHaveLength(orders.length)
    for (const result of results.filter((result) => !isOrder(result))) {
      expect([SHOP_MESSAGE.busy, SHOP_MESSAGE.soldOut]).toContain(result)
    }
    expect(new Set(orders.map(({ code_id }) => code_id)).size).toBe(
      orders.length
    )
    expect(await claimedCodes(offerId)).toHaveLength(orders.length)
    let debits = 0
    for (const uid of buyers) {
      debits += await shopDebitsOf(uid)
    }
    expect(debits).toBe(orders.length)
  })

  it('同一个人拿两把不同的键并发买限购 1 的商品: 恰好一单、扣一次, 另一个报已达限购', async () => {
    const offerId = await newOffer({ price: 10, limit_quantity: 1 })
    await addCodes(offerId, [{}, {}])
    const uid = await newUser(100)

    const results = await raceBehindLock(LOCK_USER, [uid], 2, () => [
      buy(uid, offerId),
      buy(uid, offerId)
    ])

    expect(results.filter(isOrder)).toHaveLength(1)
    expect(results).toContain(SHOP_MESSAGE.limitReached)
    expect(await ordersOf(offerId)).toHaveLength(1)
    expect(await claimedCodes(offerId)).toHaveLength(1)
    expect(await balanceOf(uid)).toBe(90)
    expect(await shopDebitsOf(uid)).toBe(1)
  })

  // 余额够 3 次: 后到的两个扣点照样成立, 一路走到写订单撞 (user_id, request_key) 唯一索引, 整个
  // 事务回滚 (点退回、码放回)。余额只够 1 次: 后到的两个扣点落空 (萌萌点不足)。两种都按键
  // 回读到先到的那一单, 作为重放返回
  it.each([
    { balance: 30, branch: '撞唯一索引后回滚' },
    { balance: 10, branch: '扣点落空' }
  ])(
    '同一把键并发 3 次, 余额 $balance ($branch): 一单、扣一次, 三个应答是同一单',
    async ({ balance }) => {
      const offerId = await newOffer({ price: 10 })
      await addCodes(offerId, [{}, {}, {}])
      const uid = await newUser(balance)
      const key = randomUUID()

      const results = await raceBehindLock(LOCK_USER, [uid], 3, () => [
        buy(uid, offerId, 10, key),
        buy(uid, offerId, 10, key),
        buy(uid, offerId, 10, key)
      ])

      expect(results.every(isOrder)).toBe(true)
      const orders = results.filter(isOrder)
      expect(new Set(orders.map(({ order }) => order.id)).size).toBe(1)
      expect(new Set(orders.map(({ order }) => order.code)).size).toBe(1)
      expect(orders.map(({ replayed }) => replayed).sort()).toEqual([
        false,
        true,
        true
      ])
      expect(await ordersOf(offerId)).toHaveLength(1)
      expect(await claimedCodes(offerId)).toHaveLength(1)
      expect(await balanceOf(uid)).toBe(balance - 10)
      expect(await shopDebitsOf(uid)).toBe(1)
    }
  )

  // 客户端拿应答里的余额写回镜像, 不自己减价格: 应答丢失后隔一阵重放, 它必须是扣过一次的那个数
  it('应答里的余额是成交之后现读的: 首次是扣过的, 隔着别的变动再重放是当下的, 不再扣一次', async () => {
    const offerId = await newOffer({ price: 10 })
    await addCodes(offerId, [{}, {}])
    const uid = await newUser(100)
    const key = randomUUID()

    const first = await buy(uid, offerId, 10, key)
    expect(isOrder(first) && first.balance).toMatchObject({
      uid,
      moemoepoint: 90
    })
    await expect(buy(uid, offerId)).resolves.toMatchObject({
      replayed: false,
      balance: { uid, moemoepoint: 80 }
    })

    const again = await buy(uid, offerId, 10, key)
    expect(again).toMatchObject({
      replayed: true,
      balance: { uid, moemoepoint: 80 }
    })
    expect(await balanceOf(uid)).toBe(80)
    expect(await ordersOf(offerId)).toHaveLength(2)
  })

  it('过期的码不卖: id 更小的过期码被跳过; 只剩过期码的商品是已售罄 (不是库存紧张)', async () => {
    const past = new Date(Date.now() - 60_000)
    const future = new Date(Date.now() + 86_400_000)
    const offerId = await newOffer({ price: 10 })
    const [expired, , valid] = await addCodes(offerId, [
      { expires_at: past },
      { claimed_at: past },
      { expires_at: future }
    ])
    const onlyExpired = await newOffer({ price: 10 })
    await addCodes(onlyExpired, [{ expires_at: past }, { expires_at: past }])
    const uid = await newUser(30)

    const result = await buy(uid, offerId)
    expect(isOrder(result) && result.order).toMatchObject({
      codeExpiresAt: future.toISOString()
    })
    expect(await ordersOf(offerId)).toEqual([
      expect.objectContaining({ code_id: valid })
    ])
    const left = await prisma.orm.public.shop_code
      .where({ id: expired })
      .select('claimed_at')
      .firstOrThrow()
    expect(left.claimed_at).toBeNull()
    // 购买应答里的商品是买完之后的状态
    expect(isOrder(result) && result.offer).toMatchObject({
      id: offerId,
      stock: 0,
      viewerUsed: 1
    })

    await expect(buy(uid, onlyExpired)).resolves.toBe(SHOP_MESSAGE.soldOut)
    expect(await balanceOf(uid)).toBe(20)

    const { offers, balance } = await getShopPageData(uid)
    expect(balance).toMatchObject({ uid, moemoepoint: 20 })
    expect(
      offers
        .filter(({ id }) => id === offerId || id === onlyExpired)
        .map(({ id, stock }) => ({ id, stock }))
    ).toEqual([
      { id: offerId, stock: 0 },
      { id: onlyExpired, stock: 0 }
    ])
  })

  it('清理码的 DELETE 与在途认领相撞: 等认领提交后跳过那一行, 订单留下, 没有外键错误', async () => {
    const offerId = await newOffer({ price: 10 })
    const [first, second] = await addCodes(offerId, [{}, {}])
    const uid = await newUser(10)
    const cleaner = await connect()

    let deleted: Promise<QueryResult> | undefined
    const [result] = await raceBehindLock(
      LOCK_OFFER,
      [offerId],
      1,
      () => [buy(uid, offerId)],
      async (_, observer) => {
        // 购买已经领到 first、停在写订单上; 清理排到 first 的行锁后面
        deleted = cleaner.query(
          'DELETE FROM shop_code WHERE offer_id = $1 AND claimed_at IS NULL',
          [offerId]
        )
        await waitForLockWaiters(observer, 2)
      }
    )

    expect(isOrder(result)).toBe(true)
    await expect(deleted).resolves.toMatchObject({ rowCount: 1 })
    expect(await ordersOf(offerId)).toEqual([
      expect.objectContaining({ user_id: uid, code_id: first })
    ])
    const codes = await prisma.orm.public.shop_code
      .where({ offer_id: offerId })
      .select('id', 'claimed_at')
      .all()
    expect(codes).toEqual([{ id: first, claimed_at: expect.any(Date) }])
    expect(codes.map(({ id }) => id)).not.toContain(second)
  })

  it('每月限购按站点月: 上个月最后一毫秒的单不算, 本月第一毫秒的单算; 每人限购不分月', async () => {
    const monthStart = getKunSiteMonthStart(new Date())
    const uid = await newUser(30)
    // 摆一单在指定时刻 (码直接标成已认领)
    const seedOrder = async (offerId: number, created: Date) => {
      const [codeId] = await addCodes(offerId, [{ claimed_at: created }])
      await prisma.orm.public.shop_order.create({
        price: 10,
        request_key: randomUUID(),
        user_id: uid,
        offer_id: offerId,
        code_id: codeId,
        created
      })
    }
    const lastMonth = await newOffer({
      limit_quantity: 1,
      limit_period: 'month'
    })
    const thisMonth = await newOffer({
      limit_quantity: 1,
      limit_period: 'month'
    })
    const lifetime = await newOffer({
      limit_quantity: 1,
      limit_period: 'lifetime'
    })
    for (const offerId of [lastMonth, thisMonth, lifetime]) {
      await addCodes(offerId, [{}])
    }
    await seedOrder(lastMonth, new Date(monthStart.getTime() - 1))
    await seedOrder(thisMonth, monthStart)
    await seedOrder(lifetime, new Date(monthStart.getTime() - 1))

    // 页面上的用量与下单时的判定同一个口径
    const before = new Map(
      (await getShopPageData(uid)).offers.map((offer) => [
        offer.id,
        offer.viewerUsed
      ])
    )
    expect(
      [lastMonth, thisMonth, lifetime].map((id) => before.get(id))
    ).toEqual([0, 1, 1])

    await expect(buy(uid, lastMonth)).resolves.toMatchObject({
      offer: { viewerUsed: 1 }
    })
    await expect(buy(uid, thisMonth)).resolves.toBe(SHOP_MESSAGE.limitReached)
    await expect(buy(uid, lifetime)).resolves.toBe(SHOP_MESSAGE.limitReached)
    expect(await balanceOf(uid)).toBe(20)
    expect(await shopDebitsOf(uid)).toBe(1)
  })

  it('同一把键换了商品: 顺序的 (快路径) 与并发的 (撞唯一索引后回读) 都回页面已更新, 只扣一次', async () => {
    const offerA = await newOffer({ price: 10 })
    const offerB = await newOffer({ price: 10 })
    await addCodes(offerA, [{}])
    await addCodes(offerB, [{}])
    const uid = await newUser(30)
    const key = randomUUID()

    await expect(buy(uid, offerA, 10, key)).resolves.toMatchObject({
      replayed: false
    })
    await expect(buy(uid, offerB, 10, key)).resolves.toBe(SHOP_MESSAGE.stale)
    expect(await claimedCodes(offerB)).toEqual([])

    const offerC = await newOffer({ price: 10 })
    const offerD = await newOffer({ price: 10 })
    await addCodes(offerC, [{}])
    await addCodes(offerD, [{}])
    const raced = randomUUID()
    const results = await raceBehindLock(LOCK_USER, [uid], 2, () => [
      buy(uid, offerC, 10, raced),
      buy(uid, offerD, 10, raced)
    ])
    expect(results.filter(isOrder)).toHaveLength(1)
    expect(results).toContain(SHOP_MESSAGE.stale)

    expect(await balanceOf(uid)).toBe(10)
    expect(await shopDebitsOf(uid)).toBe(2)
  })

  it('价格对不上什么都不扣: 事务外读到的已是新价, 或扣点之后才读到新价', async () => {
    const offerId = await newOffer({ price: 10 })
    await addCodes(offerId, [{}])
    const uid = await newUser(30)

    await expect(buy(uid, offerId, 9)).resolves.toBe(SHOP_MESSAGE.priceChanged)

    // 请求先过了事务外的快速失败 (旧价 10), 停在扣点上时后台把价改成 12
    const [result] = await raceBehindLock(
      LOCK_USER,
      [uid],
      1,
      () => [buy(uid, offerId, 10)],
      () =>
        prisma.orm.public.shop_offer
          .where({ id: offerId })
          .updateFirst({ price: 12 })
    )
    expect(result).toBe(SHOP_MESSAGE.priceChanged)

    expect(await balanceOf(uid)).toBe(30)
    expect(await shopDebitsOf(uid)).toBe(0)
    expect(await claimedCodes(offerId)).toEqual([])
    expect(await ordersOf(offerId)).toEqual([])
  })

  it('买家的账号删掉之后订单随之级联, 码仍是已认领, 不会再卖给别人', async () => {
    const offerId = await newOffer({ price: 10 })
    const [codeId] = await addCodes(offerId, [{}])
    const buyer = await newUser(10)
    await expect(buy(buyer, offerId)).resolves.toMatchObject({
      replayed: false
    })

    kunExisting(
      await prisma.orm.public.user
        .where({ id: buyer })
        .select('id')
        .deleteFirst()
    )

    expect(await ordersOf(offerId)).toEqual([])
    const code = await prisma.orm.public.shop_code
      .where({ id: codeId })
      .select('claimed_at')
      .firstOrThrow()
    expect(code.claimed_at).toBeInstanceOf(Date)

    const next = await newUser(10)
    await expect(buy(next, offerId)).resolves.toBe(SHOP_MESSAGE.soldOut)
    expect(await balanceOf(next)).toBe(10)
    const { offers, balance } = await getShopPageData(null)
    expect(offers.find(({ id }) => id === offerId)).toMatchObject({
      stock: 0,
      viewerUsed: null
    })
    expect(balance).toBeNull()
  })
})
