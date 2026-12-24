import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { toKunIsoDate } from '~/utils/isoDate'
import type { ShopPurchaseResult } from '~/types/api/shop'

// 走真实的 kunRoute 与解析器: 游客与坏入参在 handler 之前被拦下, 不碰 service

const { verifyHeaderCookieMock, purchaseMock, listMock } = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  purchaseMock: vi.fn(),
  listMock: vi.fn()
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))
vi.mock('~/app/api/shop/order/service', () => ({
  purchaseShopOffer: purchaseMock,
  listShopOrders: listMock
}))
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule(
    new Proxy(
      {},
      {
        get: (_, key) => {
          throw new Error(`不应访问 prisma.${String(key)}`)
        }
      }
    )
  )
)

import { GET, POST } from '~/app/api/shop/order/route'

const UID = 7
const KEY = '0f6c1b7e-3a52-4c1e-9d0b-6a1f2e3d4c5b'

const post = (body: unknown) =>
  new NextRequest('http://localhost/api/shop/order', {
    method: 'POST',
    body: JSON.stringify(body)
  })

const get = (query: string) =>
  new NextRequest(`http://localhost/api/shop/order?${query}`)

const result: ShopPurchaseResult = {
  order: {
    id: 9,
    offerId: 5,
    offerTitle: '一年会员兑换码',
    price: 100,
    code: 'CODE-77',
    codeExpiresAt: null,
    created: toKunIsoDate(new Date('2026-11-20T01:02:03.004Z'))
  },
  offer: {
    id: 5,
    title: '一年会员兑换码',
    description: '',
    price: 100,
    stock: 2,
    limitQuantity: 1,
    limitPeriod: 'month',
    viewerUsed: 1
  },
  balance: { uid: UID, moemoepoint: 20, asOf: 1000 },
  replayed: false
}

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue({ uid: UID, role: 1, name: 'kun' })
  purchaseMock.mockResolvedValue(result)
  listMock.mockResolvedValue({ orders: [], total: 0 })
})

describe('POST /api/shop/order', () => {
  it('成交: 原样回 service 的结果, 以会话里的 uid 调用', async () => {
    const res = await POST(post({ offerId: 5, price: 100, requestKey: KEY }))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(result)
    expect(purchaseMock).toHaveBeenCalledWith(
      { offerId: 5, price: 100, requestKey: KEY },
      UID
    )
  })

  it('业务失败的字符串以 200 回出', async () => {
    purchaseMock.mockResolvedValue('已售罄')

    const res = await POST(post({ offerId: 5, price: 100, requestKey: KEY }))

    expect(res.status).toBe(200)
    expect(await res.json()).toBe('已售罄')
  })

  it('游客: 用户未登录, 不进 service', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    const res = await POST(post({ offerId: 5, price: 100, requestKey: KEY }))

    expect(await res.json()).toBe('用户未登录')
    expect(purchaseMock).not.toHaveBeenCalled()
  })

  it.each([
    { name: '小数价格', body: { offerId: 5, price: 99.5, requestKey: KEY } },
    { name: '价格为 0', body: { offerId: 5, price: 0, requestKey: KEY } },
    {
      name: '小数商品 id',
      body: { offerId: 5.5, price: 100, requestKey: KEY }
    },
    { name: '缺商品 id', body: { price: 100, requestKey: KEY } },
    { name: '缺幂等键', body: { offerId: 5, price: 100 } },
    { name: '幂等键过短', body: { offerId: 5, price: 100, requestKey: 'abc' } },
    {
      name: '幂等键带非法字符',
      body: { offerId: 5, price: 100, requestKey: `${KEY.slice(0, 30)} !` }
    },
    { name: '请求体不是对象', body: 'buy' }
  ])('坏入参 ($name): 回校验消息, 不进 service', async ({ body }) => {
    const res = await POST(post(body))

    expect(typeof (await res.json())).toBe('string')
    expect(purchaseMock).not.toHaveBeenCalled()
  })
})

describe('GET /api/shop/order', () => {
  it('以会话里的 uid 与解析后的分页调用', async () => {
    listMock.mockResolvedValue({ orders: [result.order], total: 1 })

    const res = await GET(get('page=2&limit=20'))

    expect(await res.json()).toEqual({ orders: [result.order], total: 1 })
    expect(listMock).toHaveBeenCalledWith({ page: 2, limit: 20 }, UID)
  })

  it('游客: 用户未登录', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    const res = await GET(get('page=1&limit=10'))

    expect(await res.json()).toBe('用户未登录')
    expect(listMock).not.toHaveBeenCalled()
  })

  it('每页超过 50 条被拒', async () => {
    const res = await GET(get('page=1&limit=51'))

    expect(typeof (await res.json())).toBe('string')
    expect(listMock).not.toHaveBeenCalled()
  })
})
