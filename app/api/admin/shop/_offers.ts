import { kunModels } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { toShopLimitPeriod } from '~/constants/shop'
import { toKunIsoDate } from '~/utils/isoDate'
import type { KunTx } from '~/prisma/index'
import type { AdminShopCodeCounts, AdminShopOffer } from '~/types/api/shop'
import type { KunRowOf } from '~/prisma/builder'

// 后台商店的只读查询: 商品列表与每个商品的码池计数, 路由的 GET、两个写接口的读回与 /admin/shop
// 的页面读取器共用这一个映射。
// 这里不写审计, 也不导入 offer / code 两个 service: 管理审计的覆盖按 route 文件的导入闭包对账
// (app/api/__tests__/routeManifest.test.ts), 它被两边导入, 再导入其中一边就会把那边的审计动作
// 拖进另一个 route 文件的闭包

// 逐列点名: 以后给 shop_offer 加列不会不经意进响应
export const adminShopOfferSelect = kunModels.shop_offer.fragment((offers) =>
  offers.select(
    'id',
    'title',
    'description',
    'price',
    'limit_quantity',
    'limit_period',
    'on_sale',
    'created',
    'updated'
  )
)

export type AdminShopOfferRow = KunRowOf<typeof adminShopOfferSelect>

export const EMPTY_SHOP_CODE_COUNTS: AdminShopCodeCounts = {
  total: 0,
  claimed: 0,
  available: 0,
  expired: 0
}

export const toAdminShopOffer = (
  row: AdminShopOfferRow,
  codes: AdminShopCodeCounts
): AdminShopOffer => ({
  id: row.id,
  title: row.title,
  description: row.description,
  price: row.price,
  limitQuantity: row.limit_quantity,
  limitPeriod: toShopLimitPeriod(row.limit_period),
  onSale: row.on_sale,
  codes,
  created: toKunIsoDate(row.created),
  updated: toKunIsoDate(row.updated)
})

// 四个数出自同一条语句 (同一个快照), 总数恒等于另外三项之和: 分几条查的话, 两条之间插进来的
// 导入、清理或购买会让各项对不上。按 (商品, 有效期) 分组, 每组数总行数与 claimed_at 非空的行数,
// 过没过期在这里拿读回的有效期与 now 比: SQL 里不绑定时间参数, 也就碰不到无时区列与会话时区的
// 换算。组数是「商品数 × 每个商品导入时选过的不同有效期」, 后台一次导入一个有效期, 不会多。
// 只按 offer_id IN (列出的商品) 聚合。
// 「过期」与购买的认领同一个口径: expires_at <= now 的不再卖出
const countShopCodes = async (
  db: KunTx,
  offerIds: number[],
  now: Date
): Promise<Map<number, AdminShopCodeCounts>> => {
  const counts = new Map<number, AdminShopCodeCounts>()
  if (!offerIds.length) {
    return counts
  }
  const groups = await db.orm.public.shop_code
    .where((code) => code.offer_id.in(offerIds))
    .groupBy('offer_id', 'expires_at')
    .aggregate((aggregate) => ({
      total: aggregate.count(),
      claimed: aggregate.count('claimed_at')
    }))
  for (const group of groups) {
    const current = counts.get(group.offer_id) ?? { ...EMPTY_SHOP_CODE_COUNTS }
    const unclaimed = group.total - group.claimed
    current.total += group.total
    current.claimed += group.claimed
    if (group.expires_at && group.expires_at.getTime() <= now.getTime()) {
      current.expired += unclaimed
    } else {
      current.available += unclaimed
    }
    counts.set(group.offer_id, current)
  }
  return counts
}

// 全部商品 (在售与下架的), 新建的在前。不分页: 商品由超级管理员手工建、不删除, 数量很小, 后台一屏
// 列完; kunPageSlice 是 offset 分页的原语, 这里用不上
export const listAdminShopOffers = async (
  db: KunTx = prisma,
  now = new Date()
): Promise<AdminShopOffer[]> => {
  const rows = await db.orm.public.shop_offer
    .with(adminShopOfferSelect)
    .orderBy((offer) => offer.id.desc())
    .all()
  const counts = await countShopCodes(
    db,
    rows.map((row) => row.id),
    now
  )
  return rows.map((row) =>
    toAdminShopOffer(row, counts.get(row.id) ?? { ...EMPTY_SHOP_CODE_COUNTS })
  )
}

// 一个商品的最新状态, 写接口在自己的事务里读回 (前端把它整条换进列表)。不存在时 null
export const getAdminShopOffer = async (
  id: number,
  db: KunTx = prisma,
  now = new Date()
): Promise<AdminShopOffer | null> => {
  const row = await db.orm.public.shop_offer
    .where({ id })
    .with(adminShopOfferSelect)
    .first()
  if (!row) {
    return null
  }
  const counts = await countShopCodes(db, [row.id], now)
  return toAdminShopOffer(
    row,
    counts.get(row.id) ?? { ...EMPTY_SHOP_CODE_COUNTS }
  )
}
