import { and, or } from '@prisma/orm-postgres/orm-client'
import { prisma } from '~/prisma/index'
import { toShopLimitPeriod } from '~/constants/shop'
import { getKunSiteMonthStart } from '~/utils/time'
import { shopOfferRowSelect, toShopOfferView } from './_dto'
import type { KunFilter } from '~/prisma/builder'
import type { ShopLimitPeriod } from '~/constants/shop'
import type { PointBalanceSnapshot } from '~/types/api/session'
import type { ShopOfferView, ShopPageData } from '~/types/api/shop'
import type { ShopOfferRow } from './_dto'

// 商店的读: 在售商品、每个商品还能卖出的码数、访客本人的余额与在限购周期里的用量。商店页的
// 读取器与购买应答 (app/api/shop/order/service.ts) 共用, 下单时的限购判定也从这里取「本周期」的口径。
// 不加锁、不开事务: 页面上的数字只是展示, 卖不卖得出、限购到没到由购买事务自己再判

// 还能卖出的码: 没卖出、没过期。与购买认领那条原生 SQL 同一个口径 (expires_at > now 才卖)
export const sellableCodeWhere =
  (now: Date): KunFilter<'shop_code'> =>
  (code) =>
    and(
      code.claimed_at.isNull(),
      or(code.expires_at.isNull(), code.expires_at.gt(now))
    )

// 限购周期里的订单: 每月限购只数本站点月 (UTC+8) 起的订单, 每人限购数全部
export const shopLimitPeriodWhere =
  (period: ShopLimitPeriod, now: Date): KunFilter<'shop_order'> =>
  (order) =>
    period === 'month' ? order.created.gte(getKunSiteMonthStart(now)) : and()

// 每个商品的库存: 一条 groupBy, 只聚合列出来的这几个商品 (形状由
// order/__tests__/service.sql.test.ts 钉住)
const countSellableCodes = async (offerIds: number[], now: Date) => {
  const groups = await prisma.orm.public.shop_code
    .where((code) => code.offer_id.in(offerIds))
    .where(sellableCodeWhere(now))
    .groupBy('offer_id')
    .aggregate((aggregate) => ({ total: aggregate.count() }))
  return new Map(groups.map((group) => [group.offer_id, group.total]))
}

// 访客本人在各商品「各自的限购周期」里的订单数, 一次往返: 按周期把商品分成两组, 每组是 OR 的
// 一支 (每月的那一支多带 created 的下界), 整条按 offer_id 分组。走 (user_id, offer_id, created)
// 索引。不限购的商品也数 (按它登记的周期), 卡片不显示, 但 ShopOfferView 的语义对所有商品一致
const countViewerUsage = async (
  uid: number,
  offers: ShopOfferRow[],
  now: Date
) => {
  const byPeriod = new Map<ShopLimitPeriod, number[]>()
  for (const offer of offers) {
    const period = toShopLimitPeriod(offer.limit_period)
    byPeriod.set(period, [...(byPeriod.get(period) ?? []), offer.id])
  }
  const groups = await prisma.orm.public.shop_order
    .where({ user_id: uid })
    .where((order) =>
      or(
        ...[...byPeriod].map(([period, offerIds]) =>
          and(
            order.offer_id.in(offerIds),
            shopLimitPeriodWhere(period, now)(order)
          )
        )
      )
    )
    .groupBy('offer_id')
    .aggregate((aggregate) => ({ total: aggregate.count() }))
  return new Map(groups.map((group) => [group.offer_id, group.total]))
}

// 给商品行配上库存与访客用量。viewerUid 为 null (游客) 时不查用量, viewerUsed 为 null
export const buildShopOfferViews = async (
  offers: ShopOfferRow[],
  viewerUid: number | null,
  now = new Date()
): Promise<ShopOfferView[]> => {
  if (!offers.length) {
    return []
  }
  const [stock, usage] = await Promise.all([
    countSellableCodes(
      offers.map((offer) => offer.id),
      now
    ),
    viewerUid === null ? null : countViewerUsage(viewerUid, offers, now)
  ])
  return offers.map((offer) =>
    toShopOfferView(
      offer,
      stock.get(offer.id) ?? 0,
      usage ? (usage.get(offer.id) ?? 0) : null
    )
  )
}

// 单个商品的最新状态, 给购买应答用 (客户端整条换进列表)。收的是已读出的商品行而不是 id:
// 商品可能刚被下架, 这里不按 on_sale 过滤; 商品不删除, 订单读得到它
export const getShopOfferView = async (
  offer: ShopOfferRow,
  viewerUid: number
): Promise<ShopOfferView> => {
  const [view] = await buildShopOfferViews([offer], viewerUid)
  return view
}

// 商店页与购买应答下传的余额。时刻在查询之前取: 之后才提交的变动不算进这份快照
export const getPointBalance = async (
  uid: number
): Promise<PointBalanceSnapshot | null> => {
  const asOf = Date.now()
  const user = await prisma.orm.public.user
    .where({ id: uid })
    .select('moemoepoint')
    .first()
  return user && { uid, moemoepoint: user.moemoepoint, asOf }
}

// 商店页的数据。按 id 升序: 商品没有排序字段, 先上架的在前, 新上架的排到后面, 顺序稳定。
// 余额随页面下传: 软导航里根布局不重渲染, 客户端镜像里的余额停在上次整页加载, 期间被点赞之类
// 的变动它不知道
export const getShopPageData = async (
  viewerUid: number | null
): Promise<ShopPageData> => {
  const [offers, balance] = await Promise.all([
    prisma.orm.public.shop_offer
      .where({ on_sale: true })
      .with(shopOfferRowSelect)
      .orderBy((offer) => offer.id.asc())
      .all(),
    viewerUid === null ? null : getPointBalance(viewerUid)
  ])
  return { offers: await buildShopOfferViews(offers, viewerUid), balance }
}
