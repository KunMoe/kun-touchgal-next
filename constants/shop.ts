// 萌萌点商店的取值域与文案。商品的价格、库存、限购本身是超级管理员在 /admin/shop 维护的运营
// 数据 (shop_offer / shop_code), 不在这里, 也不进 constants/points.ts 的 POINT_RULES

// 限购周期: lifetime 是每人累计, month 按站点月 (UTC+8) 重新计
export const SHOP_LIMIT_PERIODS = ['lifetime', 'month'] as const
export type ShopLimitPeriod = (typeof SHOP_LIMIT_PERIODS)[number]

export const SHOP_LIMIT_PERIOD_LABEL: Record<ShopLimitPeriod, string> = {
  lifetime: '每人限购',
  month: '每月限购'
}

// 库里的 limit_period 是 string: 认不出的值按每人累计算 (更严的那一种)
export const toShopLimitPeriod = (value: string): ShopLimitPeriod =>
  value === 'month' ? 'month' : 'lifetime'

// 清理未卖出的兑换码时的范围
export const SHOP_CODE_CLEAR_SCOPES = ['expired', 'all'] as const
export type ShopCodeClearScope = (typeof SHOP_CODE_CLEAR_SCOPES)[number]

export const SHOP_LIMITS = {
  // 与 shop_offer 的列宽一致
  titleMax: 107,
  descriptionMax: 1007,
  priceMax: 1_000_000,
  limitQuantityMax: 99,
  // 与 shop_code.code 的列宽一致
  codeMax: 128,
  // 一次导入的行数与整段文本的长度 (每行一个码加换行)
  importLinesMax: 2000,
  importTextMax: 2000 * 130,
  orderPageMax: 50
} as const

// 购买失败的文案, 服务端原样返回。客户端按常量比 (不写字面量) 判断两件事, 都在
// components/shop/shopView.ts: 要不要把主按钮换成刷新页面 (shopFailureNeedsRefresh), 以及这是不是
// 服务端对这一单的明确答复 (getShopFailureHint: 不在这张表里的失败要提示去「我的物品」核对)
export const SHOP_MESSAGE = {
  insufficient: '萌萌点不足',
  unavailable: '商品已下架',
  priceChanged: '价格已变动, 请刷新后重试',
  limitReached: '已达限购数量',
  soldOut: '已售罄',
  // 剩下的码都被还没提交的购买锁着: 其中有人失败的话还会放回来
  busy: '库存紧张, 请稍后重试',
  stale: '页面已更新, 请刷新后重试'
} as const
