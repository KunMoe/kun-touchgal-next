import * as z from 'zod'
import { SHOP_LIMIT_PERIOD_LABEL } from '~/constants/shop'
import { parseKunSiteDayEnd } from '~/utils/time'
import {
  adminShopOfferCreateSchema,
  adminShopOfferUpdateSchema
} from '~/validations/shop'
import type { ShopCodeClearScope, ShopLimitPeriod } from '~/constants/shop'
import type {
  AdminShopClearResult,
  AdminShopCodeCounts,
  AdminShopImportResult,
  AdminShopOffer
} from '~/types/api/shop'

// /admin/shop 的纯逻辑: 商品表单与商品之间的映射、合并更新的差量、导入 / 清理结果的文案。
// 没有 DOM 测试层, 能下沉的规则都放在这里, 由 __tests__/changes.test.ts 覆盖

// 表单里的商品。两个数字框存输入的原文, 提交时才转成数
export interface ShopOfferDraft {
  title: string
  description: string
  price: string
  limitQuantity: string
  limitPeriod: ShopLimitPeriod
  onSale: boolean
}

const { shape } = adminShopOfferCreateSchema

// 数字框的原文先按 Number 转 (与服务端 z.coerce 同一个口径: 去首尾空白, 空串是 0, 转不成数的是
// NaN), 再交给请求体 schema 的同一个字段: 范围、整数与文案只在 validations/shop.ts 一处
const fromNumberText = <T extends z.ZodType<number, number>>(field: T) =>
  z
    .string()
    .transform((text) => Number(text))
    .pipe(field)

// 表单自己的投影 (useKunZodForm 用): 字段与新建的请求体一一对应, 只有两个数字框的输入是字符串。
// 编辑时也拿它校验整张表单, 再由 diffShopOffer 比出要发的键
export const shopOfferFormSchema = adminShopOfferCreateSchema.extend({
  price: fromNumberText(shape.price),
  limitQuantity: fromNumberText(shape.limitQuantity)
})

export type ShopOfferFormValues = z.output<typeof shopOfferFormSchema>
export type ShopOfferCreateBody = z.input<typeof adminShopOfferCreateSchema>
export type ShopOfferUpdateBody = z.input<typeof adminShopOfferUpdateSchema>

// 新商品默认下架: 先导入兑换码再上架
export const EMPTY_SHOP_OFFER_DRAFT: ShopOfferDraft = {
  title: '',
  description: '',
  price: '',
  limitQuantity: '0',
  limitPeriod: 'lifetime',
  onSale: false
}

export const shopOfferToDraft = (offer: AdminShopOffer): ShopOfferDraft => ({
  title: offer.title,
  description: offer.description,
  price: String(offer.price),
  limitQuantity: String(offer.limitQuantity),
  limitPeriod: offer.limitPeriod,
  onSale: offer.onSale
})

// 限购数量框里的值是否表示限购: 与提交时同一个口径。转不成正整数的先按不限购显示 (周期选择框
// 禁用), 提交时由 schema 报错
export const isShopOfferLimited = (limitQuantity: string) => {
  const value = Number(limitQuantity)
  return Number.isInteger(value) && value > 0
}

// 新建的请求体。不限购时周期不起作用, 存默认的每人累计: 以后改成限购时, 选择框不会停在一个
// 没人选过的值上
export const toShopOfferCreateBody = (
  values: ShopOfferFormValues
): ShopOfferCreateBody =>
  values.limitQuantity > 0 ? values : { ...values, limitPeriod: 'lifetime' }

// 合并更新的请求体 (adminShopOfferUpdateSchema): 只带与基线不同的键, 一个都没有时返回 null, 界面
// 不发请求。基线是打开弹窗时列表里的这一行: 别人在那之后改过、这边没动的字段不会被写回去。
// 标题与说明已经过 schema 的 trim, 只差首尾空白不算修改。不限购时周期不起作用, 不比它 (不为一个
// 不生效的值写一次审计)
export const diffShopOffer = (
  base: AdminShopOffer,
  values: ShopOfferFormValues
): ShopOfferUpdateBody | null => {
  const changes = {
    ...(values.title !== base.title ? { title: values.title } : {}),
    ...(values.description !== base.description
      ? { description: values.description }
      : {}),
    ...(values.price !== base.price ? { price: values.price } : {}),
    ...(values.limitQuantity !== base.limitQuantity
      ? { limitQuantity: values.limitQuantity }
      : {}),
    ...(values.limitQuantity > 0 && values.limitPeriod !== base.limitPeriod
      ? { limitPeriod: values.limitPeriod }
      : {}),
    ...(values.onSale !== base.onSale ? { onSale: values.onSale } : {})
  }
  return Object.keys(changes).length > 0 ? { id: base.id, ...changes } : null
}

// 与前台商品卡片的事实行同一个写法 (utils/shop/offerFacts.ts)
export const formatShopOfferLimit = (
  offer: Pick<AdminShopOffer, 'limitQuantity' | 'limitPeriod'>
) =>
  offer.limitQuantity > 0
    ? `${SHOP_LIMIT_PERIOD_LABEL[offer.limitPeriod]} ${offer.limitQuantity}`
    : '不限购'

// 在售却没有可卖的码: 前台显示已售罄, 是后台最该看到的状态
export const isShopOfferStranded = (
  offer: Pick<AdminShopOffer, 'onSale' | 'codes'>
) => offer.onSale && offer.codes.available === 0

// 一次清理按列表里的计数会删掉的码数 (实际删了多少以应答的 deleted 为准)。卖出的码从不删除
export const shopCodesToClear = (
  codes: AdminShopCodeCounts,
  scope: ShopCodeClearScope
) => (scope === 'expired' ? codes.expired : codes.available + codes.expired)

// 导入框里的非空行数, 实时显示用。逐行的校验与去重在 utils/shop/codeLines.ts 的 parseShopCodeLines
export const countShopCodeLines = (text: string) =>
  text.split(/\r?\n/).filter((line) => line.trim()).length

// 有效期框: 空 (含只有空白) 为长期有效
export const toShopCodeExpiresOn = (text: string) => text.trim() || null

// 有效期框的提交前检查 (空着不算), 与服务端的 siteDay (validations/shop.ts) 同样两步、同样文案:
// 先看格式, 格式对了再看是不是真有这一天
export const shopCodeExpiryError = (text: string) => {
  const day = toShopCodeExpiresOn(text)
  if (day === null) {
    return null
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return '日期格式应为 YYYY-MM-DD'
  }
  return parseKunSiteDayEnd(day) === null ? '日期无效' : null
}

// 填的这一天 (站点日) 已经过完: 这样导入的码直接算作已过期, 不会卖出
export const isPastShopCodeExpiry = (text: string, now: Date) => {
  const day = toShopCodeExpiresOn(text)
  const end = day === null ? null : parseKunSiteDayEnd(day)
  return end !== null && end.getTime() <= now.getTime()
}

// 写接口的结果文案。ok 为假时界面按提醒处理, 不当成功
export interface ShopAdminOutcome {
  ok: boolean
  message: string
}

// 一个都没新增 (全是重复的或已导入过的) 是提醒: 码池没有变化
export const describeShopCodeImport = (
  result: AdminShopImportResult
): ShopAdminOutcome => {
  if (result.inserted === 0) {
    return {
      ok: false,
      message: `没有新增兑换码, 提交的 ${result.submitted} 个都跳过了 (重复或已导入过)`
    }
  }
  const skipped =
    result.skipped > 0 ? `, 跳过 ${result.skipped} 个 (重复或已导入过)` : ''
  return { ok: true, message: `新增 ${result.inserted} 个兑换码${skipped}` }
}

export const describeShopCodeClear = (
  result: AdminShopClearResult
): ShopAdminOutcome =>
  result.deleted > 0
    ? { ok: true, message: `已删除 ${result.deleted} 个未卖出的兑换码` }
    : { ok: false, message: '没有可删除的兑换码' }

// 导入 / 清理之后重新取一次列表, 只换这个商品的码计数: 这一行别的字段仍以本页写接口的应答为准
// (在途的上架 / 下架应答不会被一份更早发出的列表盖掉)。新列表里没有这个商品时原样返回
export const withFreshShopCodes = (
  offers: AdminShopOffer[],
  fresh: AdminShopOffer[],
  offerId: number
) => {
  const latest = fresh.find((offer) => offer.id === offerId)
  if (!latest) {
    return offers
  }
  return offers.map((offer) =>
    offer.id === offerId ? { ...offer, codes: latest.codes } : offer
  )
}
