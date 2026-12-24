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
import {
  closeDbContract,
  dbContractUrl,
  openDbContract
} from '~/server/db/__tests__/dbContract'
import { createShopDbHarness } from '~/app/api/shop/__tests__/shopDbHarness'
import { containsPattern } from '~/server/db/likePattern'
import { kunCount } from '~/server/db/rows'
import type { KunTx } from '~/prisma/index'

// 后台的三条写路径 (导入码、改商品、清理码) 彼此之间与同在途购买在真实 PostgreSQL 上相撞 (运行方式见
// server/db/__tests__/dbContract.ts), 核对 server/db/locks.ts 的 LOCK_PROTOCOL 规则 G 的前提:
// - 导入: 解析器排好序之后一条 INSERT … ON CONFLICT DO NOTHING, 两次有交集的导入不互等成环
// - 改商品: 非键 UPDATE, 与购买写订单时外键检查对商品行取的 KEY SHARE 相容, 不等购买提交
// - 清理: 一条平铺 WHERE 的 DELETE, 等在途认领的那一行, 提交之后复检跳过, 其余照删
// 购买一侧的并发结果在 app/api/shop/order/__tests__/service.db.test.ts

// 会话缓存在 Redis 里, 与这里要看的事无关
vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: vi.fn()
}))

type ContractDb = Awaited<ReturnType<typeof openDbContract>>
type TxBody = (tx: KunTx) => Promise<unknown>

describe.skipIf(!dbContractUrl)(
  'admin shop writes vs purchases on real PostgreSQL',
  () => {
    let prisma: ContractDb
    let purchaseShopOffer: typeof import('~/app/api/shop/order/service').purchaseShopOffer
    let codeService: typeof import('~/app/api/admin/shop/code/service')
    let updateShopOffer: typeof import('~/app/api/admin/shop/offer/service').updateShopOffer
    const {
      connect,
      newUser,
      newAdmin,
      newOffer,
      addCodes,
      balanceOf,
      shopDebitsOf,
      ordersOf,
      waitForLockWaiters,
      ledgerMismatches,
      cleanup
    } = createShopDbHarness(() => prisma)

    beforeAll(async () => {
      prisma = await openDbContract()
      ;({ purchaseShopOffer } = await import('~/app/api/shop/order/service'))
      codeService = await import('~/app/api/admin/shop/code/service')
      ;({ updateShopOffer } =
        await import('~/app/api/admin/shop/offer/service'))
    })

    afterEach(async () => {
      vi.restoreAllMocks()
      try {
        await expect(ledgerMismatches()).resolves.toEqual([])
      } finally {
        await cleanup()
      }
    })

    afterAll(async () => {
      await closeDbContract()
    })

    const buy = (uid: number, offerId: number, price = 10) =>
      purchaseShopOffer({ offerId, price, requestKey: randomUUID() }, uid)

    // 让下一次购买停在「订单已写入、事务未提交」: 包一层 prisma.transaction, 把回调拿到的事务
    // 客户端换成只拦 shop_order 上那次 create 的代理。真的 create (INSERT 与读回) 做完之后, 等
    // release 才把结果交回购买。停住的这一刻, 购买已经对商品行取了外键检查的 KEY SHARE, 对认领到
    // 的码行持有 FOR UPDATE, 两把锁都要到提交才放。只拦第一次 create, 别的事务原样放过
    const pauseAfterOrderInsert = () => {
      let markInserted = () => {}
      const inserted = new Promise<void>((resolve) => {
        markInserted = resolve
      })
      let release = () => {}
      const released = new Promise<void>((resolve) => {
        release = resolve
      })
      let armed = true

      const pause = async (created: Promise<unknown>) => {
        armed = false
        const row = await created
        markInserted()
        await released
        return row
      }

      // 换掉一个属性, 其余原样取自 target (方法绑回它自己)
      const override = <T extends object>(
        target: T,
        name: string,
        replacement: (value: object) => unknown
      ): T =>
        new Proxy({} as T, {
          has: (_, key) => key in target,
          get(_, key) {
            const value: unknown = Reflect.get(target, key)
            if (key === name) {
              return replacement(value as object)
            }
            return typeof value === 'function' ? value.bind(target) : value
          }
        })

      // shop_order 上的链式调用一步步包下去, 直到 create
      const pausing = (orders: object): object =>
        new Proxy(
          {},
          {
            get(_, key) {
              const value: unknown = Reflect.get(orders, key)
              if (typeof value !== 'function') {
                return value
              }
              return (...args: unknown[]) => {
                const result: unknown = value.apply(orders, args)
                return key === 'create'
                  ? pause(result as Promise<unknown>)
                  : pausing(result as object)
              }
            }
          }
        )

      const wrap = (tx: KunTx): KunTx =>
        override(tx, 'orm', (orm) =>
          override(orm, 'public', (models) =>
            override(models, 'shop_order', (orders) =>
              armed ? pausing(orders) : orders
            )
          )
        )

      const original = prisma.transaction.bind(prisma) as unknown as (
        body: TxBody,
        options?: unknown
      ) => Promise<unknown>
      vi.spyOn(prisma, 'transaction').mockImplementation(((
        body: TxBody,
        options?: unknown
      ) => {
        const wrapped: TxBody = (tx) => body(wrap(tx))
        return options === undefined
          ? original(wrapped)
          : original(wrapped, options)
      }) as never)

      return { inserted, release: () => release() }
    }

    // 限时完成: 被锁挡住的语句在这里超时, 而不是一直等到用例超时
    const within = async <T>(ms: number, promise: Promise<T>): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        return await Promise.race([
          promise,
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error(`${ms}ms 内没有完成, 多半是在等锁`)),
              ms
            )
          })
        ])
      } finally {
        clearTimeout(timer)
      }
    }

    const range = (n: number) => Array.from({ length: n }, (_, i) => i)

    it.each([
      { name: '同一个商品', twoOffers: false },
      { name: '两个商品', twoOffers: true }
    ])(
      '两次有交集的导入并发 ($name): 不死锁, 每个码恰好一行, inserted 之和等于去重后的码数',
      async ({ twoOffers }) => {
        const admin = await newAdmin()
        const offerA = await newOffer()
        const offerB = twoOffers ? await newOffer() : offerA
        const tag = randomUUID().slice(0, 8)
        const shared = range(6).map((i) => `S-${tag}-${i}`)
        const onlyA = range(6).map((i) => `A-${tag}-${i}`)
        const onlyB = range(6).map((i) => `B-${tag}-${i}`)
        // 提交的文本故意倒序、换行符各不相同: 排序是解析器的事
        const textA = [...shared, ...onlyA].reverse().join('\n')
        const textB = [...onlyB, ...shared].reverse().join('\r\n')

        // 闸门: 一条没提交的插入占住共有码中间的那一个。两次导入都按解析器排好的升序插入, 先碰到
        // 第一个共有码的那一次插到闸门前停住 (等闸门的事务结束), 另一次插完自己独有的码之后停在
        // 第一个共有码上 (等前者)。两个都就位之后闸门回滚放行。
        // 这道闸门让「顺序不一致就成环」变成确定的: 若一次升序、一次降序, 两边各从闸门的一侧占了
        // 共有码, 放行之后互等, 库报 40P01 (把解析结果改成一升一降的突变测过)。不设闸门的话,
        // 十几行的 INSERT 在微秒内插完, 两边几乎碰不到交错
        const [holder, observer] = [await connect(), await connect()]
        await holder.query('BEGIN')
        await holder.query(
          'INSERT INTO shop_code (offer_id, code) VALUES ($1, $2)',
          [offerA, shared[3]]
        )
        const pending = [
          codeService.importShopCodes(
            { offerId: offerA, text: textA, expiresOn: null },
            admin
          ),
          codeService.importShopCodes(
            { offerId: offerB, text: textB, expiresOn: null },
            admin
          )
        ]
        const settled = Promise.allSettled(pending)
        try {
          await waitForLockWaiters(observer, 2)
        } finally {
          await holder.query('ROLLBACK')
          await settled
        }
        const results = await Promise.all(pending)

        const distinct = new Set([...shared, ...onlyA, ...onlyB]).size
        expect(results).toEqual([
          expect.objectContaining({ submitted: 12 }),
          expect.objectContaining({ submitted: 12 })
        ])
        const counts = results.map((result) => {
          if (typeof result === 'string') {
            throw new Error(result)
          }
          expect(result.skipped).toBe(result.submitted - result.inserted)
          return result.inserted
        })
        expect(counts[0] + counts[1]).toBe(distinct)
        // 后提交的那一次只插进了自己独有的 6 个
        expect([...counts].sort((a, b) => a - b)).toEqual([6, 12])

        const rows = await prisma.orm.public.shop_code
          .where((code) => code.code.like(containsPattern(tag)))
          .select('code', 'offer_id')
          .all()
        expect(rows).toHaveLength(distinct)
        expect(new Set(rows.map(({ code }) => code)).size).toBe(distinct)
        const offerOf = new Map<string, number>(
          rows.map(({ code, offer_id }) => [code, offer_id])
        )
        for (const code of onlyA) {
          expect(offerOf.get(code)).toBe(offerA)
        }
        for (const code of onlyB) {
          expect(offerOf.get(code)).toBe(offerB)
        }
        if (twoOffers) {
          // 共有的码整批归先提交的那一次
          const winner = counts[0] === 12 ? offerA : offerB
          for (const code of shared) {
            expect(offerOf.get(code)).toBe(winner)
          }
        }
      }
    )

    it.each([
      {
        name: '改价',
        changes: { price: 20 },
        after: { price: 20, onSale: true }
      },
      {
        name: '下架',
        changes: { onSale: false },
        after: { price: 10, onSale: false }
      }
    ])(
      '购买已写入订单 (持有商品行的 KEY SHARE) 时后台$name: 修改不等它就提交, 购买随后按它核对过的价格提交',
      async ({ changes, after }) => {
        const admin = await newAdmin()
        const offerId = await newOffer({ price: 10 })
        await addCodes(offerId, [{}])
        const buyer = await newUser(30)

        const pause = pauseAfterOrderInsert()
        const purchase = buy(buyer, offerId)
        let settled = false
        const markSettled = () => {
          settled = true
        }
        // 两个分支都接: 购买若失败, 这里不留下没人接的 rejection, 失败由下面的断言报出
        purchase.then(markSettled, markSettled)
        try {
          await within(3000, pause.inserted)

          // 前提: 购买此刻确实拿着商品行的 KEY SHARE。FOR UPDATE 与它冲突 (NOWAIT 立即报 55P03),
          // FOR NO KEY UPDATE 与它相容
          const probe = await connect()
          await probe.query('BEGIN')
          await expect(
            probe.query(
              'SELECT 1 FROM shop_offer WHERE id = $1 FOR UPDATE NOWAIT',
              [offerId]
            )
          ).rejects.toMatchObject({ code: '55P03' })
          await probe.query('ROLLBACK')
          await probe.query('BEGIN')
          await probe.query(
            'SELECT 1 FROM shop_offer WHERE id = $1 FOR NO KEY UPDATE NOWAIT',
            [offerId]
          )
          await probe.query('ROLLBACK')

          // 购买停着不提交: 修改若要等它, 在限时里就完成不了
          await expect(
            within(2000, updateShopOffer({ id: offerId, ...changes }, admin))
          ).resolves.toMatchObject({ id: offerId, ...after })
          expect(settled).toBe(false)
        } finally {
          pause.release()
        }

        await expect(purchase).resolves.toMatchObject({
          order: { price: 10 },
          replayed: false
        })
        expect(await ordersOf(offerId)).toEqual([
          expect.objectContaining({ user_id: buyer, price: 10 })
        ])
        expect(await balanceOf(buyer)).toBe(20)
        expect(await shopDebitsOf(buyer)).toBe(1)
        await expect(
          prisma.orm.public.shop_offer
            .where({ id: offerId })
            .select('price', 'on_sale')
            .firstOrThrow()
        ).resolves.toEqual({ price: after.price, on_sale: after.onSale })
        await expect(
          kunCount(prisma.orm.public.admin_log.where({ user_id: admin.uid }))
        ).resolves.toBe(1)
      }
    )

    it('清理全部未卖出的码 vs 已认领码的在途购买: DELETE 等那一行, 购买提交后跳过它, 其余照删, 订单留下', async () => {
      const admin = await newAdmin()
      const offerId = await newOffer({ price: 10 })
      const [claimed, ...others] = await addCodes(offerId, [{}, {}, {}])
      const buyer = await newUser(10)

      const pause = pauseAfterOrderInsert()
      const purchase = buy(buyer, offerId)
      let clearing: ReturnType<typeof codeService.clearShopCodes> | undefined
      try {
        await within(3000, pause.inserted)
        const observer = await connect()
        clearing = codeService.clearShopCodes({ offerId, scope: 'all' }, admin)
        // 清理的 DELETE 排在购买认领的那一行后面 (购买停着不提交, 它就一直等)
        await waitForLockWaiters(observer, 1)
      } finally {
        pause.release()
      }

      // 一起收: 清理若报错 (例如 23503), 它在购买之前就会落定, 先 await 购买会让它成为没人接的
      // rejection
      const [bought, cleared] = await Promise.allSettled([purchase, clearing])
      expect(bought).toMatchObject({
        status: 'fulfilled',
        value: { order: { price: 10 }, replayed: false }
      })
      expect(cleared).toEqual({
        status: 'fulfilled',
        value: { deleted: others.length }
      })

      expect(await ordersOf(offerId)).toEqual([
        expect.objectContaining({ user_id: buyer, code_id: claimed })
      ])
      await expect(
        prisma.orm.public.shop_code
          .where({ offer_id: offerId })
          .select('id', 'claimed_at')
          .all()
      ).resolves.toEqual([{ id: claimed, claimed_at: expect.any(Date) }])
      expect(await balanceOf(buyer)).toBe(0)
    })
  }
)
