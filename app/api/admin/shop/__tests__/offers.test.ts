import { beforeEach, describe, expect, it, vi } from 'vitest'

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)

vi.mock('~/prisma/index', () => rec.module)

import {
  getAdminShopOffer,
  listAdminShopOffers
} from '~/app/api/admin/shop/_offers'

// 后台商品列表的码数: 一条按 (商品, 有效期) 分组、限定在列出的商品 id 上的聚合, 四个数出自同一个
// 快照。过没过期拿读回的有效期与 now 在这里比

const OFFER_COLUMNS = {
  id: true,
  title: true,
  description: true,
  price: true,
  limit_quantity: true,
  limit_period: true,
  on_sale: true,
  created: true,
  updated: true
}
const CODE_COUNTS = {
  total: { count: true },
  claimed: { count: 'claimed_at' }
}

const NOW = new Date('2026-12-12T00:00:00.000Z')
const created = new Date('2026-12-01T00:00:00.000Z')

const offerRow = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  title: `商品 ${id}`,
  description: '',
  price: 100,
  limit_quantity: 0,
  limit_period: 'lifetime',
  on_sale: true,
  created,
  updated: created,
  ...extra
})

const group = (
  offerId: number,
  expiresAt: Date | null,
  all: number,
  claimed: number
) => ({
  offer_id: offerId,
  expires_at: expiresAt,
  total: all,
  claimed
})

beforeEach(() => {
  rec.reset()
})

describe('listAdminShopOffers', () => {
  it('全部商品新建的在前; 码数出自一条限定在这些 id 上的分组聚合', async () => {
    rec.on('shop_offer.all', [offerRow(9), offerRow(4), offerRow(2)])
    rec.on('shop_code.groupBy', [
      // 长期有效: 未卖出的都可卖
      group(9, null, 5, 2),
      // 已过期 (恰好等于 now 也算过期, 与购买的 expires_at > now 互补)
      group(9, NOW, 4, 1),
      // 未过期
      group(9, new Date(NOW.getTime() + 1), 3, 0),
      group(4, new Date(NOW.getTime() - 1), 2, 2)
    ])

    const offers = await listAdminShopOffers(undefined, NOW)

    expect(rec.outside.map(({ label }) => label)).toEqual([
      'shop_offer.all',
      'shop_code.groupBy'
    ])
    expect(rec.outside[0].args).toEqual({
      select: OFFER_COLUMNS,
      orderBy: [{ id: 'desc' }]
    })
    expect(rec.outside[1].args).toEqual({
      by: ['offer_id', 'expires_at'],
      where: { offer_id: { in: [9, 4, 2] } },
      aggregate: CODE_COUNTS
    })
    expect(offers.map(({ id, codes }) => ({ id, codes }))).toEqual([
      { id: 9, codes: { total: 12, claimed: 3, available: 6, expired: 3 } },
      { id: 4, codes: { total: 2, claimed: 2, available: 0, expired: 0 } },
      // 没有码的商品不在聚合结果里: 全是 0
      { id: 2, codes: { total: 0, claimed: 0, available: 0, expired: 0 } }
    ])
  })

  it('映射: 驼峰字段、ISO 时间, 库里认不出的限购周期按每人累计', async () => {
    rec.on('shop_offer.all', [
      offerRow(3, { limit_period: 'weekly', limit_quantity: 2, on_sale: false })
    ])
    rec.on('shop_code.groupBy', [])

    await expect(listAdminShopOffers(undefined, NOW)).resolves.toEqual([
      {
        id: 3,
        title: '商品 3',
        description: '',
        price: 100,
        limitQuantity: 2,
        limitPeriod: 'lifetime',
        onSale: false,
        codes: { total: 0, claimed: 0, available: 0, expired: 0 },
        created: '2026-12-01T00:00:00.000Z',
        updated: '2026-12-01T00:00:00.000Z'
      }
    ])
  })

  it('没有商品: 不发聚合查询', async () => {
    rec.on('shop_offer.all', [])

    await expect(listAdminShopOffers()).resolves.toEqual([])
    expect(rec.outside.map(({ label }) => label)).toEqual(['shop_offer.all'])
  })
})

describe('getAdminShopOffer', () => {
  it('按 id 取一行, 聚合只限定在这一个 id 上', async () => {
    rec.on('shop_offer.first', offerRow(9))
    rec.on('shop_code.groupBy', [group(9, null, 3, 1)])

    const offer = await getAdminShopOffer(9, undefined, NOW)

    expect(offer?.codes).toEqual({
      total: 3,
      claimed: 1,
      available: 2,
      expired: 0
    })
    expect(rec.outside.map(({ args }) => args)).toEqual([
      { where: { id: 9 }, select: OFFER_COLUMNS },
      {
        by: ['offer_id', 'expires_at'],
        where: { offer_id: { in: [9] } },
        aggregate: CODE_COUNTS
      }
    ])
  })

  it('不存在时 null, 不发聚合查询', async () => {
    rec.on('shop_offer.first', null)

    await expect(getAdminShopOffer(9)).resolves.toBeNull()
    expect(rec.outside).toHaveLength(1)
  })
})
