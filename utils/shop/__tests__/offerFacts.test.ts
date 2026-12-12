import { describe, expect, it } from 'vitest'
import { getShopOfferFacts } from '~/utils/shop/offerFacts'
import type { ShopOfferView } from '~/types/api/shop'

const offer = (patch: Partial<ShopOfferView> = {}): ShopOfferView => ({
  id: 1,
  title: '兑换码',
  description: '',
  price: 100,
  stock: 12,
  limitQuantity: 0,
  limitPeriod: 'lifetime',
  viewerUsed: null,
  ...patch
})

describe('getShopOfferFacts', () => {
  it('不限购: 剩余 + 不限购, 不论有没有用量', () => {
    expect(getShopOfferFacts(offer())).toEqual(['剩余 12', '不限购'])
    expect(getShopOfferFacts(offer({ viewerUsed: 4 }))).toEqual([
      '剩余 12',
      '不限购'
    ])
  })

  it('售罄时照样写剩余 0', () => {
    expect(getShopOfferFacts(offer({ stock: 0 }))[0]).toBe('剩余 0')
  })

  it.each([
    { limitPeriod: 'lifetime', label: '每人限购 2' },
    { limitPeriod: 'month', label: '每月限购 2' }
  ] as const)(
    '$limitPeriod: 游客只看到限购, 看不到已购',
    ({ limitPeriod, label }) => {
      expect(
        getShopOfferFacts(offer({ limitQuantity: 2, limitPeriod }))
      ).toEqual(['剩余 12', label])
    }
  )

  it.each([
    { limitPeriod: 'lifetime', label: '每人限购 3' },
    { limitPeriod: 'month', label: '每月限购 3' }
  ] as const)(
    '$limitPeriod: 已登录的访客多一段已购 a / N (0 也显示)',
    ({ limitPeriod, label }) => {
      expect(
        getShopOfferFacts(
          offer({ limitQuantity: 3, limitPeriod, viewerUsed: 0 })
        )
      ).toEqual(['剩余 12', label, '已购 0 / 3'])
      expect(
        getShopOfferFacts(
          offer({ limitQuantity: 3, limitPeriod, viewerUsed: 3 })
        )
      ).toEqual(['剩余 12', label, '已购 3 / 3'])
    }
  )
})
