import { and } from '@prisma/orm-postgres/orm-client'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { parseShopCodeLines } from '~/utils/shop/codeLines'
import { parseKunSiteDayEnd } from '~/utils/time'
import type * as z from 'zod'
import type { KunActor } from '~/constants/role'
import type {
  AdminShopClearResult,
  AdminShopImportResult
} from '~/types/api/shop'
import type {
  adminShopCodeClearSchema,
  adminShopCodeImportSchema
} from '~/validations/shop'

// 兑换码池的导入与清理, 都与管理审计同一个事务。码本身不进审计、日志与错误文案: 它是要交给
// 买家的东西, 写进后台日志就等于发给了所有能看日志的人。审计只写商品、数量、有效期与范围

const OFFER_MISSING = '商品不存在, 请刷新后重试'

const CLEAR_SCOPE_LABEL = {
  expired: '已过期的',
  all: '全部未卖出的'
} as const

export const importShopCodes = async (
  input: z.infer<typeof adminShopCodeImportSchema>,
  actor: KunActor
): Promise<AdminShopImportResult | string> => {
  // 哪一行不合格由解析器报行号; 它返回的码已去重并升序排好
  const lines = parseShopCodeLines(input.text)
  if (!lines.ok) {
    return lines.message
  }
  // 这一天 (站点日) 全天有效。schema 已用同一个函数拦下不存在的日期, 这里只防「解析不出却当成
  // 长期有效」写进库
  const expiresAt =
    input.expiresOn === null ? null : parseKunSiteDayEnd(input.expiresOn)
  if (input.expiresOn !== null && !expiresAt) {
    return '日期无效'
  }

  return kunTx('admin.shop.code.import', async (ctx) => {
    const offer = await ctx.tx.orm.public.shop_offer
      .where({ id: input.offerId })
      .select('id', 'title')
      .first()
    if (!offer) {
      return ctx.fail(OFFER_MISSING)
    }

    // 一条 INSERT … ON CONFLICT DO NOTHING, 按解析器排好的顺序: 两次有交集的导入以同样的顺序去碰
    // code 的唯一索引, 后到的只会等先到的提交, 不会互等 (LOCK_PROTOCOL 规则 G)。批内重复的已被
    // 解析器去掉, 码池里已有的 (含别的商品的、已卖出的) 由 onConflict: 'skip' 跳过
    const count = await ctx.tx.orm.public.shop_code.createAndCount(
      lines.codes.map((code) => ({
        code,
        offer_id: offer.id,
        expires_at: expiresAt
      })),
      { onConflict: 'skip' }
    )
    const result: AdminShopImportResult = {
      submitted: lines.submitted,
      inserted: count,
      skipped: lines.submitted - count
    }

    await recordAdminAudit(ctx.tx, actor, {
      action: 'shop_code.import',
      summary: `管理员 ${actor.name} 向商店商品 (ID: ${offer.id}, ${offer.title}) 导入了兑换码\n\n提交 ${result.submitted} 个, 新增 ${result.inserted} 个, 跳过 ${result.skipped} 个 (重复或码池里已有), 有效期: ${input.expiresOn ? `至 ${input.expiresOn}` : '长期有效'}`
    })
    return result
  })
}

// 只删这个商品下没卖出的码: 卖出的码被订单以 RESTRICT 引用, 永不删除。
// 一条平铺 WHERE 的 DELETE: 碰上正在被购买认领的那一行时等它提交, 拿到行锁后库按这条语句自己的
// WHERE 在这一行上复检, claimed_at 已经写上就跳过 (LOCK_PROTOCOL 规则 G)。条件若被编译进子查询,
// 复检用的是语句开始时的快照, 会去删刚卖出的码, 撞上订单的 RESTRICT 整条清理报错
// (service.sql.test.ts 钉住形状)。
// 「已过期」与购买的认领同一个口径 (expires_at <= now), now 绑定 JS 的 Date, 不写 SQL 的 now():
// 列是无时区的 UTC 墙钟, 库的 now() 按会话时区换算
export const clearShopCodes = (
  input: z.infer<typeof adminShopCodeClearSchema>,
  actor: KunActor
): Promise<AdminShopClearResult | string> =>
  kunTx('admin.shop.code.clear', async (ctx) => {
    const offer = await ctx.tx.orm.public.shop_offer
      .where({ id: input.offerId })
      .select('id', 'title')
      .first()
    if (!offer) {
      return ctx.fail(OFFER_MISSING)
    }

    const now = new Date()
    const count = await ctx.tx.orm.public.shop_code
      .where({ offer_id: offer.id, claimed_at: null })
      .where((code) =>
        input.scope === 'expired' ? code.expires_at.lte(now) : and()
      )
      .deleteAndCount()

    await recordAdminAudit(ctx.tx, actor, {
      action: 'shop_code.clear',
      summary: `管理员 ${actor.name} 清理了商店商品 (ID: ${offer.id}, ${offer.title}) ${CLEAR_SCOPE_LABEL[input.scope]}兑换码\n\n删除 ${count} 个`
    })
    return { deleted: count }
  })
