import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import {
  EMPTY_SHOP_CODE_COUNTS,
  adminShopOfferSelect,
  getAdminShopOffer,
  toAdminShopOffer
} from '~/app/api/admin/shop/_offers'
import type * as z from 'zod'
import type { KunActor } from '~/constants/role'
import type { AdminShopOffer } from '~/types/api/shop'
import type {
  adminShopOfferCreateSchema,
  adminShopOfferUpdateSchema
} from '~/validations/shop'
import type { AdminShopOfferRow } from '~/app/api/admin/shop/_offers'

// 商品的新建与修改, 都与管理审计同一个事务: 价格、限购与上下架决定了萌萌点怎么花出去,
// 谁在什么时候改成了什么必须查得到。商品不删除 (订单对它是 RESTRICT), 不卖了就下架

const OFFER_MISSING = '商品不存在, 请刷新后重试'

// 请求里的字段 → 列。审计的「改前 → 改后」与 update 的 data 都按这张表逐个点名
const OFFER_COLUMN = {
  title: 'title',
  description: 'description',
  price: 'price',
  limitQuantity: 'limit_quantity',
  limitPeriod: 'limit_period',
  onSale: 'on_sale'
} as const satisfies Record<string, keyof AdminShopOfferRow>

type OfferField = keyof typeof OFFER_COLUMN

const OFFER_FIELDS = Object.keys(OFFER_COLUMN) as OfferField[]

export const createShopOffer = (
  input: z.infer<typeof adminShopOfferCreateSchema>,
  actor: KunActor
): Promise<AdminShopOffer | string> =>
  kunTx('admin.shop.offer.create', async ({ tx }) => {
    const row = await tx.orm.public.shop_offer
      .with(adminShopOfferSelect)
      .create({
        title: input.title,
        description: input.description,
        price: input.price,
        limit_quantity: input.limitQuantity,
        limit_period: input.limitPeriod,
        on_sale: input.onSale
      })
    const view = Object.fromEntries(
      OFFER_FIELDS.map((field) => [field, row[OFFER_COLUMN[field]]])
    )
    await recordAdminAudit(tx, actor, {
      action: 'shop_offer.create',
      summary: `管理员 ${actor.name} 创建了商店商品 (ID: ${row.id})\n\n${JSON.stringify(view)}`
    })
    // 刚建的商品还没有码: 别的事务在提交之前看不到这一行, 导入不进来
    return toAdminShopOffer(row, { ...EMPTY_SHOP_CODE_COUNTS })
  })

// 合并契约 (validations/shop.ts): 请求只带改了的键, 没带的列不写。
// 只做一条非键 UPDATE (行锁是 FOR NO KEY UPDATE), 不对商品行取 FOR UPDATE、也不加锁读它:
// 下单写订单时外键检查对商品行取 KEY SHARE, 与非键 UPDATE 相容, 购买永远不必等后台改商品
// (server/db/locks.ts 的 LOCK_PROTOCOL 规则 G)。
// 「改前」是不加锁读的: 两位管理员同时改同一个商品时, 后提交的那条审计里的「改前」可能早于对方的
// 提交 (与 OIDC 客户端的修改相同)。带来的键全都与改前相同时是空操作: 不写、不记审计, 照常返回
// 这个商品的最新状态
export const updateShopOffer = (
  input: z.infer<typeof adminShopOfferUpdateSchema>,
  actor: KunActor
): Promise<AdminShopOffer | string> => {
  const { id, ...changes } = input
  return kunTx('admin.shop.offer.update', async (ctx) => {
    const before = await ctx.tx.orm.public.shop_offer
      .where({ id })
      .with(adminShopOfferSelect)
      .first()
    if (!before) {
      return ctx.fail(OFFER_MISSING)
    }

    const changed = OFFER_FIELDS.filter(
      (field) =>
        changes[field] !== undefined &&
        changes[field] !== before[OFFER_COLUMN[field]]
    )
    if (changed.length) {
      kunExisting(
        await ctx.tx.orm.public.shop_offer
          .where({ id })
          .select('id')
          .updateFirst({
            title: changes.title,
            description: changes.description,
            price: changes.price,
            limit_quantity: changes.limitQuantity,
            limit_period: changes.limitPeriod,
            on_sale: changes.onSale
          })
      )
      const lines = changed.map(
        (field) =>
          `${field}: ${JSON.stringify(before[OFFER_COLUMN[field]])} → ${JSON.stringify(changes[field])}`
      )
      await recordAdminAudit(ctx.tx, actor, {
        action: 'shop_offer.update',
        summary: `管理员 ${actor.name} 修改了商店商品 (ID: ${id}, ${before.title})\n\n${lines.join('\n')}`
      })
    }

    const offer = await getAdminShopOffer(id, ctx.tx)
    if (!offer) {
      return ctx.fail(OFFER_MISSING)
    }
    return offer
  })
}
