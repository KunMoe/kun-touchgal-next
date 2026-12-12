import { describe, expect, it } from 'vitest'
import { SHOP_LIMITS } from '~/constants/shop'
import { INT4_MAX } from '~/constants/db-limits'
import { kunZodErrorMap, kunZodErrorText } from '~/validations/errorMap'
import {
  adminShopCodeClearSchema,
  adminShopCodeImportSchema,
  adminShopOfferCreateSchema,
  adminShopOfferUpdateSchema,
  shopOrderListSchema,
  shopPurchaseSchema
} from '~/validations/shop'
import type * as z from 'zod'

// 与服务端解析入口 (app/api/utils/parseQuery.ts) 同一种解析: 解析时传入中文兜底, 错误串每条一行、
// 去重。断言的是调用方 (toast) 实际看到的那一串
const parse = <S extends z.ZodType>(schema: S, input: unknown) => {
  const result = schema.safeParse(input, { error: kunZodErrorMap })
  return result.success
    ? { ok: true as const, data: result.data as z.infer<S> }
    : { ok: false as const, message: kunZodErrorText(result.error) }
}

const messageOf = (schema: z.ZodType, input: unknown) => {
  const result = parse(schema, input)
  return result.ok ? null : result.message
}

const STALE = '页面版本已过期, 请刷新后重试'

describe('shopPurchaseSchema', () => {
  const valid = {
    offerId: 3,
    price: 300,
    requestKey: '0f8c2a4e-9d3b-4c1a-8e7f-123456789abc'
  }

  it('合法请求原样通过 (crypto.randomUUID 的形状)', () => {
    expect(parse(shopPurchaseSchema, valid)).toEqual({ ok: true, data: valid })
  })

  it.each([
    ['a'.repeat(16), true],
    ['a'.repeat(64), true],
    ['a'.repeat(15), false],
    ['a'.repeat(65), false],
    ['abc_def-ghi-jklmnop', false],
    ['中文中文中文中文中文中文中文中文', false],
    ['aaaaaaaa aaaaaaaa', false]
  ])('幂等键 %j → %s', (requestKey, ok) => {
    expect(messageOf(shopPurchaseSchema, { ...valid, requestKey })).toBe(
      ok ? null : '请求已失效, 请刷新后重试'
    )
  })

  it.each([
    [0, false],
    [1, true],
    [SHOP_LIMITS.priceMax, true],
    [SHOP_LIMITS.priceMax + 1, false],
    [12.5, false],
    ['300', true],
    ['abc', false]
  ])('价格 %j → %s', (price, ok) => {
    expect(messageOf(shopPurchaseSchema, { ...valid, price })).toBe(
      ok ? null : '价格须为 1～1000000 的整数'
    )
  })

  it.each([
    [0, false],
    [1, true],
    [INT4_MAX, true],
    [INT4_MAX + 1, false],
    [1.5, false]
  ])('商品 ID %j → %s', (offerId, ok) => {
    expect(messageOf(shopPurchaseSchema, { ...valid, offerId })).toBe(
      ok ? null : '商品 ID 无效'
    )
  })

  // 幂等键的文案只挂在 regex 上: 缺省是类型错误, 由解析入口的兜底给出
  it('缺字段: 价格报自己的文案, 幂等键报兜底的「缺少必填的参数」', () => {
    expect(messageOf(shopPurchaseSchema, { offerId: 3 })).toBe(
      '价格须为 1～1000000 的整数\n缺少必填的参数'
    )
  })
})

describe('shopOrderListSchema', () => {
  it('query 里的字符串转成整数', () => {
    expect(parse(shopOrderListSchema, { page: '2', limit: '20' })).toEqual({
      ok: true,
      data: { page: 2, limit: 20 }
    })
  })

  it.each([
    [{ page: 0, limit: 10 }, '页码无效'],
    [{ page: 1.5, limit: 10 }, '页码无效'],
    [{ page: 1, limit: 0 }, '每页数量须为 1～50 的整数'],
    [
      { page: 1, limit: SHOP_LIMITS.orderPageMax + 1 },
      '每页数量须为 1～50 的整数'
    ]
  ])('%j → %s', (input, message) => {
    expect(messageOf(shopOrderListSchema, input)).toBe(message)
  })

  it('上界本身通过', () => {
    expect(
      messageOf(shopOrderListSchema, {
        page: 1,
        limit: SHOP_LIMITS.orderPageMax
      })
    ).toBeNull()
  })
})

describe('adminShopOfferCreateSchema', () => {
  const valid = {
    title: '月卡',
    description: '一个月的会员',
    price: 300,
    limitQuantity: 0,
    limitPeriod: 'lifetime',
    onSale: false
  }

  it('合法请求通过; 标题与说明去首尾空白', () => {
    expect(
      parse(adminShopOfferCreateSchema, {
        ...valid,
        title: '  月卡 ',
        description: ' 说明\n'
      })
    ).toEqual({ ok: true, data: { ...valid, description: '说明' } })
  })

  it('带着未知键的旧页面请求整个拒绝, 只报一句', () => {
    expect(messageOf(adminShopOfferCreateSchema, { ...valid, stock: 1 })).toBe(
      STALE
    )
  })

  it.each([
    ['', '商品名称不能为空'],
    ['   ', '商品名称不能为空'],
    ['a'.repeat(SHOP_LIMITS.titleMax + 1), '商品名称不能超过 107 个字符']
  ])('标题 %j → %s', (title, message) => {
    expect(messageOf(adminShopOfferCreateSchema, { ...valid, title })).toBe(
      message
    )
  })

  it('标题的长度按去掉首尾空白之后算', () => {
    expect(
      messageOf(adminShopOfferCreateSchema, {
        ...valid,
        title: ` ${'a'.repeat(SHOP_LIMITS.titleMax)} `
      })
    ).toBeNull()
  })

  it('说明可以为空, 不能超过上限', () => {
    expect(
      messageOf(adminShopOfferCreateSchema, { ...valid, description: '' })
    ).toBeNull()
    expect(
      messageOf(adminShopOfferCreateSchema, {
        ...valid,
        description: 'a'.repeat(SHOP_LIMITS.descriptionMax + 1)
      })
    ).toBe('商品说明不能超过 1007 个字符')
  })

  it.each([
    ['month', null],
    ['lifetime', null],
    ['week', '限购周期无效'],
    [undefined, '限购周期无效']
  ])('限购周期 %j → %s', (limitPeriod, message) => {
    expect(
      messageOf(adminShopOfferCreateSchema, { ...valid, limitPeriod })
    ).toBe(message)
  })

  it.each([
    [-1, '限购数量须为 0～99 的整数 (0 为不限购)'],
    [100, '限购数量须为 0～99 的整数 (0 为不限购)'],
    [1.5, '限购数量须为 0～99 的整数 (0 为不限购)'],
    [99, null]
  ])('限购数量 %j → %s', (limitQuantity, message) => {
    expect(
      messageOf(adminShopOfferCreateSchema, { ...valid, limitQuantity })
    ).toBe(message)
  })

  it('上架状态只收布尔值', () => {
    expect(
      messageOf(adminShopOfferCreateSchema, { ...valid, onSale: 'true' })
    ).toBe('上架状态无效')
  })

  it('每个字段都必填', () => {
    const { price: _price, ...rest } = valid
    expect(messageOf(adminShopOfferCreateSchema, rest)).toBe(
      '价格须为 1～1000000 的整数'
    )
  })
})

describe('adminShopOfferUpdateSchema (合并契约)', () => {
  it('只带改了的键', () => {
    expect(parse(adminShopOfferUpdateSchema, { id: 5, onSale: true })).toEqual({
      ok: true,
      data: { id: 5, onSale: true }
    })
  })

  it.each([[{ id: 5 }], [{ id: 5, title: undefined }]])(
    '%j: 没有任何修改 → 没有需要保存的修改',
    (input) => {
      expect(messageOf(adminShopOfferUpdateSchema, input)).toBe(
        '没有需要保存的修改'
      )
    }
  )

  it('未知键: 只报「页面版本已过期」, 不再叠一句「没有需要保存的修改」', () => {
    expect(messageOf(adminShopOfferUpdateSchema, { id: 5, stock: 1 })).toBe(
      STALE
    )
    expect(
      messageOf(adminShopOfferUpdateSchema, { id: 5, price: 1, stock: 1 })
    ).toBe(STALE)
  })

  it('字段不合法时只报那个字段', () => {
    expect(messageOf(adminShopOfferUpdateSchema, { id: 5, title: '  ' })).toBe(
      '商品名称不能为空'
    )
    expect(
      messageOf(adminShopOfferUpdateSchema, { id: 5, limitPeriod: 'week' })
    ).toBe('限购周期无效')
  })

  it.each([[0], [INT4_MAX + 1], [undefined]])('id %j → 商品 ID 无效', (id) => {
    expect(messageOf(adminShopOfferUpdateSchema, { id, price: 1 })).toBe(
      '商品 ID 无效'
    )
  })

  it('id 不算修改: 每个可改字段单独带来都算一次修改', () => {
    for (const [key, value] of Object.entries({
      title: 'x',
      description: '',
      price: 1,
      limitQuantity: 0,
      limitPeriod: 'month',
      onSale: false
    })) {
      expect(
        messageOf(adminShopOfferUpdateSchema, { id: 5, [key]: value }),
        key
      ).toBeNull()
    }
  })
})

describe('adminShopCodeImportSchema', () => {
  const valid = { offerId: 7, text: 'AA-1\nBB-2', expiresOn: '2026-12-31' }

  it('合法请求原样通过; 有效期可以为 null (长期有效)', () => {
    expect(parse(adminShopCodeImportSchema, valid)).toEqual({
      ok: true,
      data: valid
    })
    expect(
      messageOf(adminShopCodeImportSchema, { ...valid, expiresOn: null })
    ).toBeNull()
  })

  // 格式不对的只报这一句: 「日期无效」的 refine 带 when, 前面已有问题时不再追加
  it.each([['2026-1-31'], ['2026/12/31'], ['2026-12-31T00:00'], ['']])(
    '有效期 %j: 只报格式不对',
    (expiresOn) => {
      expect(
        messageOf(adminShopCodeImportSchema, { ...valid, expiresOn })
      ).toBe('日期格式应为 YYYY-MM-DD')
    }
  )

  it.each([
    ['2026-02-30', '日期无效'],
    ['2026-13-01', '日期无效'],
    ['2026-00-10', '日期无效'],
    ['2025-02-29', '日期无效'],
    ['2028-02-29', null]
  ])('有效期 %j → %s', (expiresOn, message) => {
    expect(messageOf(adminShopCodeImportSchema, { ...valid, expiresOn })).toBe(
      message
    )
  })

  it('有效期不能缺省 (长期有效要明说 null)', () => {
    const { expiresOn: _expiresOn, ...rest } = valid
    expect(messageOf(adminShopCodeImportSchema, rest)).not.toBeNull()
  })

  it('整段文本有上限', () => {
    expect(
      messageOf(adminShopCodeImportSchema, {
        ...valid,
        text: 'a'.repeat(SHOP_LIMITS.importTextMax)
      })
    ).toBeNull()
    expect(
      messageOf(adminShopCodeImportSchema, {
        ...valid,
        text: 'a'.repeat(SHOP_LIMITS.importTextMax + 1)
      })
    ).toBe('一次最多导入 2000 个兑换码')
  })

  it('未知键整个拒绝', () => {
    expect(
      messageOf(adminShopCodeImportSchema, { ...valid, codes: ['AA-1'] })
    ).toBe(STALE)
  })
})

describe('adminShopCodeClearSchema', () => {
  it('query 里的字符串: offerId 转成整数', () => {
    expect(
      parse(adminShopCodeClearSchema, { offerId: '7', scope: 'expired' })
    ).toEqual({ ok: true, data: { offerId: 7, scope: 'expired' } })
    expect(
      messageOf(adminShopCodeClearSchema, { offerId: '7', scope: 'all' })
    ).toBeNull()
  })

  it.each([['claimed'], ['ALL'], [''], [undefined]])(
    '范围 %j → 清理范围无效',
    (scope) => {
      expect(messageOf(adminShopCodeClearSchema, { offerId: 7, scope })).toBe(
        '清理范围无效'
      )
    }
  )

  it('未知键整个拒绝', () => {
    expect(
      messageOf(adminShopCodeClearSchema, {
        offerId: 7,
        scope: 'all',
        force: '1'
      })
    ).toBe(STALE)
  })
})
