import { toShopLimitPeriod } from '~/constants/shop'
import { toKunIsoDate, toKunIsoDateOrNull } from '~/utils/isoDate'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { ShopOfferView, ShopOrderView } from '~/types/api/shop'

// 面向访客的商店 DTO (types/api/shop.ts) 只在这里产出: 商店页、购买应答与「我的物品」共用
// 这两个映射, 购买应答里的 offer 是客户端整条换进列表的, 与页面必须出自同一个投影。
// 兑换码只经 shopOrderSelect 读出、只进 ShopOrderView: shop_code.code 在全局 omit 里
// (prisma/columnPolicy.ts), 整行读取不带它, 只有这里显式 select 才取得到

// 逐列点名: 以后给 shop_offer 加列不会不经意进响应
export const shopOfferRowSelect = {
  id: true,
  title: true,
  description: true,
  price: true,
  limit_quantity: true,
  limit_period: true
} satisfies Prisma.shop_offerSelect

export type ShopOfferRow = Prisma.shop_offerGetPayload<{
  select: typeof shopOfferRowSelect
}>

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

export const shopOrderSelect = {
  id: true,
  price: true,
  offer_id: true,
  created: true,
  offer: { select: { title: true } },
  code: { select: { code: true, expires_at: true } }
} satisfies Prisma.shop_orderSelect

export type ShopOrderRow = Prisma.shop_orderGetPayload<{
  select: typeof shopOrderSelect
}>

export const toShopOrderView = (row: ShopOrderRow): ShopOrderView => ({
  id: row.id,
  offerId: row.offer_id,
  offerTitle: row.offer.title,
  price: row.price,
  code: row.code.code,
  codeExpiresAt: toKunIsoDateOrNull(row.code.expires_at),
  created: toKunIsoDate(row.created)
})
