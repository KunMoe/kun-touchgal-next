import { describe, expect, it } from 'vitest'
import {
  EMPTY_SHOP_OFFER_DRAFT,
  countShopCodeLines,
  describeShopCodeClear,
  describeShopCodeImport,
  diffShopOffer,
  formatShopOfferLimit,
  isPastShopCodeExpiry,
  isShopOfferLimited,
  isShopOfferStranded,
  shopCodeExpiryError,
  shopCodesToClear,
  shopOfferFormSchema,
  shopOfferToDraft,
  toShopCodeExpiresOn,
  toShopOfferCreateBody,
  withFreshShopCodes
} from '~/components/admin/shop/changes'
import { SHOP_LIMITS } from '~/constants/shop'
import {
  adminShopCodeImportSchema,
  adminShopOfferCreateSchema,
  adminShopOfferUpdateSchema
} from '~/validations/shop'
import { toKunIsoDate } from '~/utils/isoDate'
import type { ShopOfferDraft } from '~/components/admin/shop/changes'
import type { AdminShopOffer } from '~/types/api/shop'

const offer: AdminShopOffer = {
  id: 7,
  title: 'Steam 礼品卡',
  description: '面值 10 元',
  price: 500,
  limitQuantity: 2,
  limitPeriod: 'month',
  onSale: true,
  codes: { total: 10, claimed: 3, available: 5, expired: 2 },
  created: toKunIsoDate(new Date('2026-12-01T00:00:00.000Z')),
  updated: toKunIsoDate(new Date('2026-12-02T00:00:00.000Z'))
}

const draft = (patch: Partial<ShopOfferDraft> = {}): ShopOfferDraft => ({
  ...shopOfferToDraft(offer),
  ...patch
})

const parse = (value: ShopOfferDraft) => shopOfferFormSchema.safeParse(value)

const messagesOf = (value: ShopOfferDraft, field: keyof ShopOfferDraft) => {
  const result = parse(value)
  if (result.success) {
    return []
  }
  return result.error.issues
    .filter((issue) => issue.path[0] === field)
    .map((issue) => issue.message)
}

// 解析成功的表单值 (失败时测试直接报出 issues)
const valuesOf = (value: ShopOfferDraft) => {
  const result = parse(value)
  if (!result.success) {
    throw new Error(JSON.stringify(result.error.issues))
  }
  return result.data
}

describe('商品表单与商品的映射', () => {
  it('商品 → 表单: 数字框存原文, 其余原样', () => {
    expect(shopOfferToDraft(offer)).toEqual({
      title: 'Steam 礼品卡',
      description: '面值 10 元',
      price: '500',
      limitQuantity: '2',
      limitPeriod: 'month',
      onSale: true
    })
  })

  it('表单 → 商品: 原样映射回去的表单解析出的值等于原来的字段', () => {
    expect(valuesOf(draft())).toEqual({
      title: offer.title,
      description: offer.description,
      price: offer.price,
      limitQuantity: offer.limitQuantity,
      limitPeriod: offer.limitPeriod,
      onSale: offer.onSale
    })
  })

  it('空白的新商品: 默认下架、不限购; 价格与名称要填', () => {
    expect(EMPTY_SHOP_OFFER_DRAFT.onSale).toBe(false)
    expect(isShopOfferLimited(EMPTY_SHOP_OFFER_DRAFT.limitQuantity)).toBe(false)
    expect(messagesOf(EMPTY_SHOP_OFFER_DRAFT, 'title')).toEqual([
      '商品名称不能为空'
    ])
    expect(messagesOf(EMPTY_SHOP_OFFER_DRAFT, 'price')).toEqual([
      `价格须为 1～${SHOP_LIMITS.priceMax} 的整数`
    ])
    expect(messagesOf(EMPTY_SHOP_OFFER_DRAFT, 'limitQuantity')).toEqual([])
  })

  it('解析出的值能原样交给新建的请求体 schema (数字是 number, 不是字符串)', () => {
    const values = valuesOf(draft({ price: ' 42 ', limitQuantity: '3' }))
    expect(values.price).toBe(42)
    expect(values.limitQuantity).toBe(3)
    expect(adminShopOfferCreateSchema.safeParse(values).success).toBe(true)
  })
})

describe('shopOfferFormSchema: 校验规则与文案取自请求体 schema', () => {
  it.each([
    ['小数', '1.5'],
    ['0', '0'],
    ['负数', '-3'],
    ['超过上限', String(SHOP_LIMITS.priceMax + 1)],
    ['不是数字', '五百'],
    ['空着', '   ']
  ])('价格: %s 报错', (_, price) => {
    expect(messagesOf(draft({ price }), 'price')).toEqual([
      `价格须为 1～${SHOP_LIMITS.priceMax} 的整数`
    ])
  })

  it('价格的两端可取', () => {
    expect(valuesOf(draft({ price: '1' })).price).toBe(1)
    expect(valuesOf(draft({ price: String(SHOP_LIMITS.priceMax) })).price).toBe(
      SHOP_LIMITS.priceMax
    )
  })

  it.each([
    ['小数', '0.5'],
    ['负数', '-1'],
    ['超过上限', String(SHOP_LIMITS.limitQuantityMax + 1)],
    ['不是数字', 'abc']
  ])('限购数量: %s 报错', (_, limitQuantity) => {
    expect(messagesOf(draft({ limitQuantity }), 'limitQuantity')).toEqual([
      `限购数量须为 0～${SHOP_LIMITS.limitQuantityMax} 的整数 (0 为不限购)`
    ])
  })

  it('限购数量空着按 0 (不限购), 与服务端的 coerce 同一个口径', () => {
    expect(valuesOf(draft({ limitQuantity: '' })).limitQuantity).toBe(0)
  })

  it('名称: 只有空白算空, 超长报错; 首尾空白被去掉', () => {
    expect(messagesOf(draft({ title: '   ' }), 'title')).toEqual([
      '商品名称不能为空'
    ])
    expect(
      messagesOf(
        draft({ title: 'x'.repeat(SHOP_LIMITS.titleMax + 1) }),
        'title'
      )
    ).toEqual([`商品名称不能超过 ${SHOP_LIMITS.titleMax} 个字符`])
    expect(valuesOf(draft({ title: '  卡  ' })).title).toBe('卡')
  })

  it('说明可以空着, 超长报错', () => {
    expect(valuesOf(draft({ description: '' })).description).toBe('')
    expect(
      messagesOf(
        draft({ description: 'x'.repeat(SHOP_LIMITS.descriptionMax + 1) }),
        'description'
      )
    ).toEqual([`商品说明不能超过 ${SHOP_LIMITS.descriptionMax} 个字符`])
  })
})

describe('isShopOfferLimited', () => {
  it.each([
    ['0', false],
    ['', false],
    ['1.5', false],
    ['abc', false],
    ['1', true],
    [' 3 ', true]
  ])('%j → %s', (text, expected) => {
    expect(isShopOfferLimited(text)).toBe(expected)
  })
})

describe('toShopOfferCreateBody', () => {
  it('限购时周期原样', () => {
    const values = valuesOf(draft({ limitQuantity: '1', limitPeriod: 'month' }))
    expect(toShopOfferCreateBody(values).limitPeriod).toBe('month')
  })

  it('不限购时周期存默认的每人累计', () => {
    const values = valuesOf(draft({ limitQuantity: '0', limitPeriod: 'month' }))
    expect(toShopOfferCreateBody(values)).toEqual({
      ...values,
      limitPeriod: 'lifetime'
    })
  })
})

// 合并契约的客户端一半: 请求只带与基线不同的键
describe('diffShopOffer', () => {
  it('没有改动时为 null (界面不发请求)', () => {
    expect(diffShopOffer(offer, valuesOf(draft()))).toBeNull()
  })

  it('只差首尾空白不算修改', () => {
    expect(
      diffShopOffer(
        offer,
        valuesOf(draft({ title: ` ${offer.title} `, price: ' 500 ' }))
      )
    ).toBeNull()
  })

  it('只带改了的键与 id, 结果过得了更新的 schema', () => {
    const body = diffShopOffer(
      offer,
      valuesOf(draft({ price: '600', onSale: false }))
    )
    expect(body).toEqual({ id: 7, price: 600, onSale: false })
    expect(adminShopOfferUpdateSchema.safeParse(body).success).toBe(true)
  })

  it('每个字段都能单独改出来', () => {
    expect(diffShopOffer(offer, valuesOf(draft({ title: '新' })))).toEqual({
      id: 7,
      title: '新'
    })
    expect(diffShopOffer(offer, valuesOf(draft({ description: '' })))).toEqual({
      id: 7,
      description: ''
    })
    expect(
      diffShopOffer(offer, valuesOf(draft({ limitQuantity: '5' })))
    ).toEqual({ id: 7, limitQuantity: 5 })
    expect(
      diffShopOffer(offer, valuesOf(draft({ limitPeriod: 'lifetime' })))
    ).toEqual({ id: 7, limitPeriod: 'lifetime' })
  })

  it('改成不限购时不比周期: 只发数量', () => {
    expect(
      diffShopOffer(
        offer,
        valuesOf(draft({ limitQuantity: '0', limitPeriod: 'lifetime' }))
      )
    ).toEqual({ id: 7, limitQuantity: 0 })
  })

  it('从不限购改成限购时周期照常比', () => {
    const unlimited = {
      ...offer,
      limitQuantity: 0,
      limitPeriod: 'lifetime' as const
    }
    expect(
      diffShopOffer(
        unlimited,
        valuesOf(draft({ limitQuantity: '1', limitPeriod: 'month' }))
      )
    ).toEqual({ id: 7, limitQuantity: 1, limitPeriod: 'month' })
  })
})

describe('列表上的显示', () => {
  it('限购: 与前台事实行同一个写法', () => {
    expect(formatShopOfferLimit(offer)).toBe('每月限购 2')
    expect(
      formatShopOfferLimit({ limitQuantity: 1, limitPeriod: 'lifetime' })
    ).toBe('每人限购 1')
    expect(
      formatShopOfferLimit({ limitQuantity: 0, limitPeriod: 'month' })
    ).toBe('不限购')
  })

  it('在售且没有可卖的码才算断货; 下架的不算, 只剩过期的也算', () => {
    expect(isShopOfferStranded(offer)).toBe(false)
    expect(
      isShopOfferStranded({
        onSale: true,
        codes: { total: 4, claimed: 2, available: 0, expired: 2 }
      })
    ).toBe(true)
    expect(
      isShopOfferStranded({
        onSale: false,
        codes: { total: 0, claimed: 0, available: 0, expired: 0 }
      })
    ).toBe(false)
  })
})

describe('清理兑换码', () => {
  it('只清过期的数过期的; 清空全部未卖出的数可卖 + 过期, 卖出的不算', () => {
    expect(shopCodesToClear(offer.codes, 'expired')).toBe(2)
    expect(shopCodesToClear(offer.codes, 'all')).toBe(7)
  })

  it('结果: 删了才算成功', () => {
    expect(describeShopCodeClear({ deleted: 3 })).toEqual({
      ok: true,
      message: '已删除 3 个未卖出的兑换码'
    })
    expect(describeShopCodeClear({ deleted: 0 })).toEqual({
      ok: false,
      message: '没有可删除的兑换码'
    })
  })
})

describe('导入兑换码', () => {
  it('非空行数: 空行与只有空白的行不算, \\r\\n 也认', () => {
    expect(countShopCodeLines('')).toBe(0)
    expect(countShopCodeLines('A\n\n  \nB\r\nC\n')).toBe(3)
  })

  it('有效期: 空着为长期有效, 首尾空白去掉', () => {
    expect(toShopCodeExpiresOn('')).toBeNull()
    expect(toShopCodeExpiresOn('   ')).toBeNull()
    expect(toShopCodeExpiresOn(' 2027-01-31 ')).toBe('2027-01-31')
  })

  it('有效期: 与服务端同样先查格式、再查日期, 文案相同; 空着不提示', () => {
    expect(shopCodeExpiryError('')).toBeNull()
    expect(shopCodeExpiryError('  ')).toBeNull()
    expect(shopCodeExpiryError('2027-01-31')).toBeNull()
    expect(shopCodeExpiryError(' 2027-01-31 ')).toBeNull()
    expect(shopCodeExpiryError('2027/01/31')).toBe('日期格式应为 YYYY-MM-DD')
    expect(shopCodeExpiryError('2027-1-31')).toBe('日期格式应为 YYYY-MM-DD')
    expect(shopCodeExpiryError('2027-02-30')).toBe('日期无效')
    expect(shopCodeExpiryError('2027-13-01')).toBe('日期无效')
  })

  it('有效期: 提交前检查放行的值, 服务端的 schema 也放行; 拒绝的文案一致', () => {
    for (const text of ['2027-01-31', '2027/01/31', '2027-02-30']) {
      const day = toShopCodeExpiresOn(text)
      const server = adminShopCodeImportSchema.safeParse({
        offerId: 1,
        text: 'A',
        expiresOn: day
      })
      const clientError = shopCodeExpiryError(text)
      expect(server.success).toBe(clientError === null)
      if (!server.success) {
        expect(server.error.issues.map((issue) => issue.message)).toEqual([
          clientError
        ])
      }
    }
  })

  it('有效期已过: 按站点日 (UTC+8) 的最后一刻比', () => {
    // 站点时间 2026-12-12 23:59 (UTC 15:59): 当天仍有效
    const lateEvening = new Date('2026-12-12T15:59:00.000Z')
    expect(isPastShopCodeExpiry('2026-12-12', lateEvening)).toBe(false)
    expect(isPastShopCodeExpiry('2026-12-11', lateEvening)).toBe(true)
    // 站点时间 2026-12-13 00:00 (UTC 16:00): 12 日已过完
    const nextDay = new Date('2026-12-12T16:00:00.000Z')
    expect(isPastShopCodeExpiry('2026-12-12', nextDay)).toBe(true)
    expect(isPastShopCodeExpiry('', nextDay)).toBe(false)
    expect(isPastShopCodeExpiry('not a date', nextDay)).toBe(false)
  })

  it('结果: 有新增是成功, 跳过的另说; 一个都没新增是提醒', () => {
    expect(
      describeShopCodeImport({ submitted: 15, inserted: 12, skipped: 3 })
    ).toEqual({
      ok: true,
      message: '新增 12 个兑换码, 跳过 3 个 (重复或已导入过)'
    })
    expect(
      describeShopCodeImport({ submitted: 5, inserted: 5, skipped: 0 })
    ).toEqual({ ok: true, message: '新增 5 个兑换码' })
    expect(
      describeShopCodeImport({ submitted: 4, inserted: 0, skipped: 4 })
    ).toEqual({
      ok: false,
      message: '没有新增兑换码, 提交的 4 个都跳过了 (重复或已导入过)'
    })
  })

  it('刷新计数只换这个商品的 codes, 别的字段与别的商品不动', () => {
    const other = { ...offer, id: 8 }
    const fresh = [
      {
        ...offer,
        onSale: false,
        codes: { total: 20, claimed: 3, available: 15, expired: 2 }
      },
      { ...other, codes: { total: 99, claimed: 0, available: 99, expired: 0 } }
    ]
    const next = withFreshShopCodes([offer, other], fresh, 7)
    expect(next[0]).toEqual({
      ...offer,
      codes: { total: 20, claimed: 3, available: 15, expired: 2 }
    })
    expect(next[1]).toBe(other)
  })

  it('新列表里没有这个商品时原样返回', () => {
    const offers = [offer]
    expect(withFreshShopCodes(offers, [], 7)).toBe(offers)
  })
})
