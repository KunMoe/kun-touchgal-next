import { toShopLimitPeriod } from '~/constants/shop'
import { kunModels, kunRequired } from '~/prisma/builder'
import { toKunIsoDate, toKunIsoDateOrNull } from '~/utils/isoDate'
import type { ShopOfferView, ShopOrderView } from '~/types/api/shop'
import type { KunRowOf } from '~/prisma/builder'

// 面向访客的商店 DTO (types/api/shop.ts) 只在这里产出: 商店页、购买应答与「我的物品」共用
// 这两个映射, 购买应答里的 offer 是客户端整条换进列表的, 与页面必须出自同一个投影。
// 兑换码只经这里的两个订单投影读出、只进 ShopOrderView: shop_code.code 是隐藏列
// (prisma/columnPolicy.ts), 整行读取 shop_code 会被拒绝, 只有这里显式 select 才取得到

// 逐列点名: 以后给 shop_offer 加列不会不经意进响应
export const SHOP_OFFER_COLUMNS = [
  'id',
  'title',
  'description',
  'price',
  'limit_quantity',
  'limit_period'
] as const

export const shopOfferRowSelect = kunModels.shop_offer.fragment((offers) =>
  offers.select(...SHOP_OFFER_COLUMNS)
)

export type ShopOfferRow = KunRowOf<typeof shopOfferRowSelect>

// stock 与 viewerUsed 不在商品行上, 由 _offers.ts 的两条分组查询算出
export const toShopOfferView = (
  row: ShopOfferRow,
  stock: number,
  viewerUsed: number | null
): ShopOfferView => ({
  id: row.id,
  title: row.title,
  description: row.description,
  price: row.price,
  stock,
  limitQuantity: row.limit_quantity,
  limitPeriod: toShopLimitPeriod(row.limit_period),
  viewerUsed
})

const SHOP_ORDER_COLUMNS = ['id', 'price', 'offer_id', 'created'] as const

const orderCodeSelect = kunModels.shop_code.fragment((codes) =>
  codes.select('code', 'expires_at')
)

export const shopOrderSelect = kunModels.shop_order.fragment((orders) =>
  orders
    .select(...SHOP_ORDER_COLUMNS)
    .include('offer', (offer) => kunRequired(offer.select('title')))
    .include('code', (code) => kunRequired(code.with(orderCodeSelect)))
)

// 重放要连商品行一起读回: 应答里的 offer 由它算出
export const shopOrderReplaySelect = kunModels.shop_order.fragment((orders) =>
  orders
    .select(...SHOP_ORDER_COLUMNS)
    .include('offer', (offer) => kunRequired(offer.with(shopOfferRowSelect)))
    .include('code', (code) => kunRequired(code.with(orderCodeSelect)))
)

export type ShopOrderRow = KunRowOf<typeof shopOrderSelect>

export type ShopOrderReplayRow = KunRowOf<typeof shopOrderReplaySelect>

export const toShopOrderView = (row: ShopOrderRow): ShopOrderView => ({
  id: row.id,
  offerId: row.offer_id,
  offerTitle: row.offer.title,
  price: row.price,
  code: row.code.code,
  codeExpiresAt: toKunIsoDateOrNull(row.code.expires_at),
  created: toKunIsoDate(row.created)
})
