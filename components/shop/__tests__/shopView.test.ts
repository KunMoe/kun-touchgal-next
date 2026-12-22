import { describe, expect, it } from 'vitest'
import { SHOP_MESSAGE } from '~/constants/shop'
import { parseKunSiteDayEnd } from '~/utils/time'
import { toKunIsoDate, toKunIsoDateOrNull } from '~/utils/isoDate'
import {
  formatShopCodeExpiry,
  formatShopPoints,
  getShopBalanceAfter,
  getShopFailureHint,
  isShopCodeExpired,
  replaceShopOffer,
  shopFailureNeedsRefresh,
  toShopOrderItems
} from '../shopView'
import { SHOP_PURCHASE_UNKNOWN_FAILURE } from '../purchaseFlow'
import type { ShopOfferView, ShopOrderView } from '~/types/api/shop'

const offer = (id: number, patch: Partial<ShopOfferView> = {}) => ({
  id,
  title: `商品 ${id}`,
  description: '',
  price: 10,
  stock: 3,
  limitQuantity: 1,
  limitPeriod: 'lifetime' as const,
  viewerUsed: 0,
  ...patch
})

describe('replaceShopOffer', () => {
  it('按 id 整条换进列表, 顺序不变, 别的条目原样', () => {
    const list = [offer(1), offer(2), offer(3)]
    const next = offer(2, { stock: 2, viewerUsed: 1 })
    const replaced = replaceShopOffer(list, next)
    expect(replaced).toEqual([offer(1), next, offer(3)])
    expect(replaced[0]).toBe(list[0])
    expect(replaced[2]).toBe(list[2])
  })

  it('列表里没有这一条就不加进来, 返回原列表', () => {
    const list = [offer(1)]
    expect(replaceShopOffer(list, offer(9))).toBe(list)
  })
})

describe('getShopBalanceAfter', () => {
  it('余额减价格, 可以恰好为 0', () => {
    expect(getShopBalanceAfter(120, 30)).toBe(90)
    expect(getShopBalanceAfter(30, 30)).toBe(0)
  })
})

describe('shopFailureNeedsRefresh', () => {
  it('价格已变动、页面已更新、商品已下架、余额不足要刷新页面', () => {
    expect(shopFailureNeedsRefresh(SHOP_MESSAGE.priceChanged)).toBe(true)
    expect(shopFailureNeedsRefresh(SHOP_MESSAGE.stale)).toBe(true)
    expect(shopFailureNeedsRefresh(SHOP_MESSAGE.unavailable)).toBe(true)
    expect(shopFailureNeedsRefresh(SHOP_MESSAGE.insufficient)).toBe(true)
  })

  it('其余失败 (含断网与 5xx) 留在原页用同一把键重试', () => {
    for (const message of [
      SHOP_MESSAGE.limitReached,
      SHOP_MESSAGE.soldOut,
      SHOP_MESSAGE.busy,
      '网络连接失败, 请检查网络后重试',
      '服务暂时不可用, 请稍后重试 (HTTP 500)',
      '用户未登录 (HTTP 401)'
    ]) {
      expect(shopFailureNeedsRefresh(message)).toBe(false)
    }
  })
})

describe('getShopFailureHint', () => {
  it('服务端对这一单的明确答复不带提示', () => {
    for (const message of Object.values(SHOP_MESSAGE)) {
      expect(getShopFailureHint(message)).toBeNull()
    }
  })

  it('断网、超时与 5xx 说明不了成没成交: 提示先到「我的物品」核对', () => {
    for (const message of [
      '网络连接失败, 请检查网络后重试',
      '服务暂时不可用, 请稍后重试 (HTTP 500)',
      SHOP_PURCHASE_UNKNOWN_FAILURE
    ]) {
      expect(getShopFailureHint(message)).toContain('我的物品')
    }
  })
})

describe('isShopCodeExpired', () => {
  const end = parseKunSiteDayEnd('2026-12-31')!

  it('长期有效的永不过期', () => {
    expect(isShopCodeExpired(null, Date.parse('2099-01-01T00:00:00Z'))).toBe(
      false
    )
  })

  it('到期那一刻起算过期 (与服务端 expires_at > now 才卖同口径)', () => {
    const iso = end.toISOString()
    expect(isShopCodeExpired(iso, end.getTime() - 1)).toBe(false)
    expect(isShopCodeExpired(iso, end.getTime())).toBe(true)
    expect(isShopCodeExpired(iso, end.getTime() + 1)).toBe(true)
  })
})

describe('formatShopCodeExpiry', () => {
  it('没有有效期显示长期有效', () => {
    expect(formatShopCodeExpiry(null)).toBe('长期有效')
  })

  it('按站点日显示: 站点 12 月 31 日的最后一毫秒 (UTC 15:59) 仍是 12-31', () => {
    const iso = parseKunSiteDayEnd('2026-12-31')!.toISOString()
    expect(iso).toBe('2026-12-31T15:59:59.999Z')
    expect(formatShopCodeExpiry(iso)).toBe('有效期至 2026-12-31')
  })
})

describe('formatShopPoints', () => {
  it('负数用 U+2212', () => {
    expect(formatShopPoints(12)).toBe('12')
    expect(formatShopPoints(0)).toBe('0')
    expect(formatShopPoints(-18)).toBe('−18')
  })
})

describe('toShopOrderItems', () => {
  it('取到时判定一次过期', () => {
    const order = (
      id: number,
      codeExpiresAt: string | null
    ): ShopOrderView => ({
      id,
      offerId: 1,
      offerTitle: '商品 1',
      price: 10,
      code: `C${id}`,
      codeExpiresAt: toKunIsoDateOrNull(
        codeExpiresAt ? new Date(codeExpiresAt) : null
      ),
      created: toKunIsoDate(new Date('2026-12-01T00:00:00.000Z'))
    })
    const now = Date.parse('2026-12-12T00:00:00Z')
    expect(
      toShopOrderItems(
        [
          order(1, null),
          order(2, '2026-12-11T15:59:59.999Z'),
          order(3, '2026-12-31T15:59:59.999Z')
        ],
        now
      ).map((item) => [item.id, item.isExpired])
    ).toEqual([
      [1, false],
      [2, true],
      [3, false]
    ])
  })
})
