import { prisma } from '~/prisma/index'
import { invalidateUserSession } from '~/server/auth/sessionCache'
import { kunTx } from '~/server/db/tx'
import { assertInteractiveTx } from '~/server/db/locks'
import { kunPageSlice } from '~/server/db/offsetPage'
import { spendOnShopOrder } from '~/server/points/account'
import { SHOP_MESSAGE, toShopLimitPeriod } from '~/constants/shop'
import {
  shopOfferRowSelect,
  shopOrderSelect,
  toShopOrderView
} from '~/app/api/shop/_dto'
import {
  getPointBalance,
  getShopOfferView,
  sellableCodeWhere,
  shopLimitPeriodWhere
} from '~/app/api/shop/_offers'
import type * as z from 'zod'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { KunTx } from '~/prisma/index'
import type { ShopOrderPage, ShopPurchaseResult } from '~/types/api/shop'
import type { ShopOfferRow } from '~/app/api/shop/_dto'
import type {
  shopOrderListSchema,
  shopPurchaseSchema
} from '~/validations/shop'

type ShopPurchaseInput = z.infer<typeof shopPurchaseSchema>

// 重放要连商品行一起读回: 应答里的 offer 由它算出
const replaySelect = {
  ...shopOrderSelect,
  offer: { select: shopOfferRowSelect }
} satisfies Prisma.shop_orderSelect

type ReplayRow = Prisma.shop_orderGetPayload<{ select: typeof replaySelect }>

const findOrderByKey = (uid: number, requestKey: string) =>
  prisma.shop_order.findUnique({
    where: { user_id_request_key: { user_id: uid, request_key: requestKey } },
    select: replaySelect
  })

// 成交之后这个商品与买家余额的最新状态, 首次成交与重放共用。余额给绝对值: 重放时客户端分不清
// 自己的镜像减没减过那一单 (离开商店页再回来、整页刷新都会带回扣过的余额)
const readAfterPurchase = async (offer: ShopOfferRow, uid: number) => {
  const [view, balance] = await Promise.all([
    getShopOfferView(offer, uid),
    getPointBalance(uid)
  ])
  return { offer: view, balance }
}

// 这把幂等键已经成交过: 原样返回那一单, 这一次没有扣点。键对上了、商品却不是这一个, 是客户端
// 拿用过的键下了别的单 (页面状态陈旧), 不成交也不返回别的商品的码。
// 会话失效再做一次: 原订单提交之后那次失效可能没有做成 (失败以 500 逃逸, 客户端正是拿同一把
// 键重试才走到这里), 顶栏的余额以服务端为准
const replay = async (
  uid: number,
  input: ShopPurchaseInput,
  order: ReplayRow
): Promise<ShopPurchaseResult | string> => {
  if (order.offer_id !== input.offerId) {
    return SHOP_MESSAGE.stale
  }
  await invalidateUserSession(uid)
  return {
    order: toShopOrderView(order),
    ...(await readAfterPurchase(order.offer, uid)),
    replayed: true
  }
}

// 认领这个商品下一枚没卖出、没过期的码, 返回它的 id; 没有可认领的返回 null。
// FOR UPDATE SKIP LOCKED: 被在途的购买 (或清理码的 DELETE) 锁着的码直接跳过、从不等待, 同一商品
// 的并发购买各领各的 (LOCK_PROTOCOL 规则 G)。拿锁时库按这一行的最新版本复检 WHERE, 已被别人
// 认领并提交的不会被领到; 外层 UPDATE 的 claimed_at IS NULL 是同一行上的第二道。
// 时间绑定成 JS Date, 不写 now(): adapter 把 Date 以不带偏移的 UTC 墙钟发出, 与全库无时区列的
// 约定一致 (prisma/__tests__/compile-contract.test.ts), now() 落进无时区列时按会话时区换算;
// 过期判定与库存统计 (_offers.ts 的 sellableCodeWhere) 也就拿同一个时刻比
const claimShopCode = async (
  tx: KunTx,
  offerId: number,
  now: Date
): Promise<number | null> => {
  assertInteractiveTx(tx)
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    WITH picked AS (
      SELECT id FROM shop_code
      WHERE offer_id = ${offerId} AND claimed_at IS NULL
        AND (expires_at IS NULL OR expires_at > ${now})
      ORDER BY id LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE shop_code c SET claimed_at = ${now}
    FROM picked WHERE c.id = picked.id AND c.claimed_at IS NULL
    RETURNING c.id`
  return rows[0]?.id ?? null
}

// 购买: 一单一码, 不退款。input.price 是买家在确认弹窗里看到的价格 (期望状态), 与库里的不符就
// 不成交。并发下不超卖、不重复扣点靠事务里的先后 (LOCK_PROTOCOL 规则 G), 不靠事务外的读
export const purchaseShopOffer = async (
  input: ShopPurchaseInput,
  uid: number
): Promise<ShopPurchaseResult | string> => {
  const { offerId, price, requestKey } = input

  const existing = await findOrderByKey(uid, requestKey)
  if (existing) {
    return replay(uid, input, existing)
  }

  // 事务外的快速失败只省一次往返, 不是安全边界: 事务里扣点之后还要再判一次
  const listed = await prisma.shop_offer.findUnique({
    where: { id: offerId },
    select: { on_sale: true, price: true }
  })
  if (!listed?.on_sale) {
    return SHOP_MESSAGE.unavailable
  }
  if (listed.price !== price) {
    return SHOP_MESSAGE.priceChanged
  }

  const created = await kunTx(
    'shop.order.create',
    async ({ tx, fail }) => {
      const now = new Date()

      // 第一条语句: 条件扣点, 拿到买家自己 user 行的锁。同一个人的并发购买 (含同一把键的重放)
      // 在这里排队, 后面的限购计数是新语句、新快照, 看得见排在前面的那一单。余额不够就什么都
      // 没扣, 后面一条都不发
      if (!(await spendOnShopOrder(tx, uid, price))) {
        return fail(SHOP_MESSAGE.insufficient)
      }

      // 不加锁的读: 后台改商品只做非键 UPDATE, 下面插入订单时外键检查对商品行取的 KEY SHARE
      // 与它相容, 两边互不等待。这一刻读到的就是成交的依据
      const offer = await tx.shop_offer.findUnique({
        where: { id: offerId },
        select: { ...shopOfferRowSelect, on_sale: true }
      })
      if (!offer?.on_sale) {
        return fail(SHOP_MESSAGE.unavailable)
      }
      if (offer.price !== price) {
        return fail(SHOP_MESSAGE.priceChanged)
      }

      if (offer.limit_quantity > 0) {
        const used = await tx.shop_order.count({
          where: {
            user_id: uid,
            offer_id: offerId,
            ...shopLimitPeriodWhere(toShopLimitPeriod(offer.limit_period), now)
          }
        })
        if (used >= offer.limit_quantity) {
          return fail(SHOP_MESSAGE.limitReached)
        }
      }

      const codeId = await claimShopCode(tx, offerId, now)
      if (codeId === null) {
        // 领不到有两种成因: 真卖完了, 或剩下的码都被还没提交的购买锁着 (其中有人失败的话
        // 还会放回来)。这一读不加锁, 看到的是已提交的状态
        const locked = await tx.shop_code.findFirst({
          where: { offer_id: offerId, ...sellableCodeWhere(now) },
          select: { id: true }
        })
        return fail(locked ? SHOP_MESSAGE.busy : SHOP_MESSAGE.soldOut)
      }

      // created 与认领时刻取同一个 now: 限购按 created 划站点月, 两者分属月界两侧的话,
      // 这一单会被算进下个月
      const order = await tx.shop_order.create({
        data: {
          price,
          request_key: requestKey,
          user_id: uid,
          offer_id: offerId,
          code_id: codeId,
          created: now
        },
        select: shopOrderSelect
      })
      return { order, offer }
    },
    // 撞 (user_id, request_key): 同一把键的另一次请求已经成交, 下面按键回读后作为重放返回
    { violations: { P2002: SHOP_MESSAGE.stale } }
  )

  if (typeof created === 'string') {
    // 任何失败都先按键回读一次: 同一把键的并发请求里, 后到的那个可能因余额已被扣过而
    // 「不足」、因先到的那一单而「已达限购」、或撞唯一索引, 而这把键其实已经成交了
    const replayed = await findOrderByKey(uid, requestKey)
    return replayed ? replay(uid, input, replayed) : created
  }

  // 失效不放进任何 catch: 它失败时点已经扣了、码已经发了, 该以 500 逃逸, 客户端拿同一把键
  // 重试会走上面的重放
  await invalidateUserSession(uid)
  return {
    order: toShopOrderView(created.order),
    ...(await readAfterPurchase(created.offer, uid)),
    replayed: false
  }
}

// 我的物品: 新买的在前。按 user_id 过滤, 码只出现在买家本人的订单里
export const listShopOrders = async (
  input: z.infer<typeof shopOrderListSchema>,
  uid: number
): Promise<ShopOrderPage> => {
  const where = { user_id: uid } satisfies Prisma.shop_orderWhereInput
  const [rows, total] = await Promise.all([
    prisma.shop_order.findMany({
      where,
      select: shopOrderSelect,
      ...kunPageSlice(input, [{ id: 'desc' }])
    }),
    prisma.shop_order.count({ where })
  ])
  return { orders: rows.map(toShopOrderView), total }
}
