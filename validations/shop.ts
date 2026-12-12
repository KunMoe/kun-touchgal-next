import * as z from 'zod'
import {
  SHOP_CODE_CLEAR_SCOPES,
  SHOP_LIMIT_PERIODS,
  SHOP_LIMITS
} from '~/constants/shop'
import { parseKunSiteDayEnd } from '~/utils/time'
import { kunId, kunInt, kunLimit, kunPage } from './primitives'

const offerId = kunId('商品 ID')

const price = kunInt(
  1,
  SHOP_LIMITS.priceMax,
  `价格须为 1～${SHOP_LIMITS.priceMax} 的整数`
)

// 购买是期望状态契约: price 是买家在确认弹窗里看到的价格, 与库里的不符就不成交;
// requestKey 是客户端为这一次购买生成的幂等键 (crypto.randomUUID), 重放只返回原订单
export const shopPurchaseSchema = z.object({
  offerId,
  price,
  requestKey: z.string().regex(/^[A-Za-z0-9-]{16,64}$/, {
    message: '请求已失效, 请刷新后重试'
  })
})

export const shopOrderListSchema = z.object({
  page: kunPage(),
  limit: kunLimit(SHOP_LIMITS.orderPageMax)
})

// 旧页面的请求体 (带着已删掉的键) 整个拒绝, 不剥掉未知键之后接着写
const staleRequest = {
  error: (issue: { code?: string }) =>
    issue.code === 'unrecognized_keys'
      ? '页面版本已过期, 请刷新后重试'
      : undefined
}

const title = z
  .string()
  .trim()
  .min(1, { message: '商品名称不能为空' })
  .max(SHOP_LIMITS.titleMax, {
    message: `商品名称不能超过 ${SHOP_LIMITS.titleMax} 个字符`
  })

const description = z
  .string()
  .trim()
  .max(SHOP_LIMITS.descriptionMax, {
    message: `商品说明不能超过 ${SHOP_LIMITS.descriptionMax} 个字符`
  })

const limitQuantity = kunInt(
  0,
  SHOP_LIMITS.limitQuantityMax,
  `限购数量须为 0～${SHOP_LIMITS.limitQuantityMax} 的整数 (0 为不限购)`
)

const limitPeriod = z.enum(SHOP_LIMIT_PERIODS, { message: '限购周期无效' })

const onSale = z.boolean({ message: '上架状态无效' })

export const adminShopOfferCreateSchema = z.strictObject(
  { title, description, price, limitQuantity, limitPeriod, onSale },
  staleRequest
)

// 改商品是合并契约: 请求只带这一次改了的字段 (客户端由 components/admin/shop/changes.ts 与列表里
// 这一行比出来), 没带的列不写。上架 / 下架就是只带 onSale 的一次修改
export const adminShopOfferUpdateSchema = z
  .strictObject(
    {
      id: offerId,
      title: title.optional(),
      description: description.optional(),
      price: price.optional(),
      limitQuantity: limitQuantity.optional(),
      limitPeriod: limitPeriod.optional(),
      onSale: onSale.optional()
    },
    staleRequest
  )
  .refine(
    (input) =>
      Object.entries(input).some(
        ([key, value]) => key !== 'id' && value !== undefined
      ),
    {
      message: '没有需要保存的修改',
      // 旧页面的请求体只报「页面版本已过期」: 未知键不中止解析, 不加这一句会再多报一条
      when: (payload) => payload.issues.length === 0
    }
  )

// 'YYYY-MM-DD', 按站点日 (UTC+8) 解释: 这一天全天有效
const siteDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: '日期格式应为 YYYY-MM-DD' })
  // 格式不对的已经报过一条, 不再为同一个值追加「日期无效」
  .refine((value) => parseKunSiteDayEnd(value) !== null, {
    message: '日期无效',
    when: (payload) => payload.issues.length === 0
  })

// text 是一行一个兑换码的整段文本, 由服务端经 utils/shop/codeLines.ts 的 parseShopCodeLines 解析
// (哪一行不合格要报行号, 放在 zod 里说不清)。expiresOn 是整批的有效期, null 为长期有效
export const adminShopCodeImportSchema = z.strictObject(
  {
    offerId,
    text: z.string().max(SHOP_LIMITS.importTextMax, {
      message: `一次最多导入 ${SHOP_LIMITS.importLinesMax} 个兑换码`
    }),
    expiresOn: siteDay.nullable()
  },
  staleRequest
)

// expired 只清未卖出且已过期的, all 清全部未卖出的; 卖出的码永不删除
export const adminShopCodeClearSchema = z.strictObject(
  {
    offerId,
    scope: z.enum(SHOP_CODE_CLEAR_SCOPES, { message: '清理范围无效' })
  },
  staleRequest
)
