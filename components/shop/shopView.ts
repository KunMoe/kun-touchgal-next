import { SHOP_MESSAGE } from '~/constants/shop'
import { formatDate } from '~/utils/time'
import type { ShopOfferView, ShopOrderView } from '~/types/api/shop'

// 商店页的纯展示规则, 用例在 __tests__/shopView.test.ts

// 购买应答里的 offer 是服务端买完之后算的 (库存、本人用量), 按 id 整条换进列表, 客户端不自己
// 加减。列表里没有这一条 (页面加载之后才上架的) 就不加进来
export const replaceShopOffer = (
  offers: ShopOfferView[],
  next: ShopOfferView
): ShopOfferView[] =>
  offers.some((offer) => offer.id === next.id)
    ? offers.map((offer) => (offer.id === next.id ? next : offer))
    : offers

export const getShopBalanceAfter = (balance: number, price: number) =>
  balance - price

// 这几种失败拿同一个价格、同一把键重试只会再失败一次, 弹窗里换成「刷新页面」(整页重新加载)。
// 余额不足也在内: 按钮点得下去说明这一页的余额已经过时 (在别处花掉了), 刷新之后才看得到还差多少。
// 重新加载会丢掉这一页记着的幂等键: 服务端回这几句之前已经按键查过, 这把键没有成交过, 丢了不会
// 让哪一单重复。不是 router.refresh(): 商品列表是从 props 播种的 state, 它不会被换掉
const SHOP_REFRESH_FAILURES: ReadonlySet<string> = new Set([
  SHOP_MESSAGE.insufficient,
  SHOP_MESSAGE.priceChanged,
  SHOP_MESSAGE.stale,
  SHOP_MESSAGE.unavailable
])

export const shopFailureNeedsRefresh = (message: string) =>
  SHOP_REFRESH_FAILURES.has(message)

// 与服务端「还能卖」的口径一致: expires_at > now 才算没过期
export const isShopCodeExpired = (codeExpiresAt: string | null, now: number) =>
  codeExpiresAt !== null && Date.parse(codeExpiresAt) <= now

// 有效期落库的是站点日 (UTC+8) 的最后一毫秒, formatDate 按站点时间显示出来就是那一天
export const formatShopCodeExpiry = (codeExpiresAt: string | null) =>
  codeExpiresAt === null
    ? '长期有效'
    : `有效期至 ${formatDate(codeExpiresAt, { isShowYear: true })}`

// 余额可以为负 (取消点赞会收回已发的萌萌点)。负号用 U+2212, 与收支明细一致
export const formatShopPoints = (value: number) =>
  value < 0 ? `\u2212${-value}` : String(value)

export const SHOP_ORDER_PAGE_SIZE = 10

// 「我的物品」的一行: 过期与否在取到这一页时判定一次, 渲染里不读时钟
export interface ShopOrderItem extends ShopOrderView {
  isExpired: boolean
}

export const toShopOrderItems = (
  orders: ShopOrderView[],
  now: number
): ShopOrderItem[] =>
  orders.map((order) => ({
    ...order,
    isExpired: isShopCodeExpired(order.codeExpiresAt, now)
  }))
