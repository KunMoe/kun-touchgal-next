import type { ShopLimitPeriod } from '~/constants/shop'
import type { KunIsoDate } from '~/types/date'
import type { PointBalanceSnapshot } from './session'

// 萌萌点商店的 DTO。只由 app/api/shop/_dto.ts 与 app/api/admin/shop/_offers.ts 的映射产出;
// 时间一律是 ISO 字符串

// 面向访客的在售商品。兑换码本身不在这里: 它只出现在买家本人的 ShopOrderView 里
export interface ShopOfferView {
  id: number
  title: string
  description: string
  price: number
  // 还能卖出的码数 (未卖出且未过期)
  stock: number
  // 0 表示不限购
  limitQuantity: number
  limitPeriod: ShopLimitPeriod
  // 访客本人在当前限购周期里已买的数量; 游客为 null
  viewerUsed: number | null
}

// 买家本人的订单, 带着发给他的兑换码
export interface ShopOrderView {
  id: number
  offerId: number
  offerTitle: string
  // 成交价
  price: number
  code: string
  codeExpiresAt: KunIsoDate | null
  created: KunIsoDate
}

export interface ShopPurchaseResult {
  order: ShopOrderView
  // 买完之后这个商品的最新状态 (库存、本人用量), 客户端整条换进列表
  offer: ShopOfferView
  // 成交之后读到的余额 (重放也是现读的), 客户端以它为准, 不自己减价格; 账号刚被删掉时为 null
  balance: PointBalanceSnapshot | null
  // 这把幂等键已经成交过: 返回的是原订单, 这一次没有再扣点
  replayed: boolean
}

export interface ShopPageData {
  offers: ShopOfferView[]
  // 访客本人此刻的余额; 页面按游客渲染时为 null
  balance: PointBalanceSnapshot | null
}

export interface ShopOrderPage {
  orders: ShopOrderView[]
  total: number
}

export interface AdminShopCodeCounts {
  total: number
  claimed: number
  // 未卖出且未过期
  available: number
  // 未卖出但已过期
  expired: number
}

export interface AdminShopOffer {
  id: number
  title: string
  description: string
  price: number
  limitQuantity: number
  limitPeriod: ShopLimitPeriod
  onSale: boolean
  codes: AdminShopCodeCounts
  created: KunIsoDate
  updated: KunIsoDate
}

export interface AdminShopImportResult {
  // 去掉空行之后提交的行数
  submitted: number
  inserted: number
  // 批内重复的与码池里已有的
  skipped: number
}

export interface AdminShopClearResult {
  deleted: number
}
