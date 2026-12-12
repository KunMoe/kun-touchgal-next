import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// 走真实的 kunRoute 与解析器: 能力门 (超级管理员)、请求体的 schema、操作者原样下传

const {
  verifyHeaderCookieMock,
  listAdminShopOffersMock,
  createShopOfferMock,
  updateShopOfferMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  listAdminShopOffersMock: vi.fn(),
  createShopOfferMock: vi.fn(),
  updateShopOfferMock: vi.fn()
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))
vi.mock('~/app/api/admin/shop/_offers', () => ({
  listAdminShopOffers: listAdminShopOffersMock
}))
vi.mock('~/app/api/admin/shop/offer/service', () => ({
  createShopOffer: createShopOfferMock,
  updateShopOffer: updateShopOfferMock
}))

import { GET, POST, PUT } from '~/app/api/admin/shop/offer/route'

const root = { uid: 1, role: 4, name: 'root' }

const request = (method: string, body?: unknown) =>
  new NextRequest('http://localhost/api/admin/shop/offer', {
    method,
    body: body === undefined ? undefined : JSON.stringify(body)
  })

const createBody = {
  title: '  月卡 ',
  description: '',
  price: 300,
  limitQuantity: 1,
  limitPeriod: 'month',
  onSale: false
}

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue(root)
  listAdminShopOffersMock.mockResolvedValue([])
  createShopOfferMock.mockResolvedValue({ id: 5 })
  updateShopOfferMock.mockResolvedValue({ id: 5 })
})

describe('能力门: 只有超级管理员', () => {
  it.each([
    ['GET', () => GET(request('GET'))],
    ['POST', () => POST(request('POST', createBody))],
    ['PUT', () => PUT(request('PUT', { id: 5, price: 1 }))]
  ])('%s: 管理员 (role 3) 被拒, 不碰服务', async (_method, call) => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 2, role: 3, name: 'mod' })

    const res = await call()

    expect(await res.json()).toBe('本页面仅超级管理员可访问')
    expect(listAdminShopOffersMock).not.toHaveBeenCalled()
    expect(createShopOfferMock).not.toHaveBeenCalled()
    expect(updateShopOfferMock).not.toHaveBeenCalled()
  })

  it('未登录被拒', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    expect(await (await GET(request('GET'))).json()).toBe('用户未登录')
    expect(listAdminShopOffersMock).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/shop/offer', () => {
  it('返回全部商品的列表', async () => {
    listAdminShopOffersMock.mockResolvedValue([{ id: 5 }, { id: 4 }])

    const res = await GET(request('GET'))

    expect(await res.json()).toEqual([{ id: 5 }, { id: 4 }])
    expect(listAdminShopOffersMock).toHaveBeenCalledWith()
  })
})

describe('POST /api/admin/shop/offer', () => {
  it('合法请求 (标题去首尾空白) 交给服务, 带上操作者', async () => {
    const res = await POST(request('POST', createBody))

    expect(await res.json()).toEqual({ id: 5 })
    expect(createShopOfferMock).toHaveBeenCalledWith(
      { ...createBody, title: '月卡' },
      root
    )
  })

  it.each([
    [{ ...createBody, stock: 3 }, '页面版本已过期, 请刷新后重试'],
    [{ ...createBody, price: 1.5 }, '价格须为 1～1000000 的整数'],
    [{ ...createBody, limitPeriod: 'week' }, '限购周期无效']
  ])('schema 拦下的请求不进服务: %j', async (body, message) => {
    const res = await POST(request('POST', body))

    expect(await res.json()).toBe(message)
    expect(createShopOfferMock).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/shop/offer', () => {
  it('只带改了的键, 原样交给服务', async () => {
    const res = await PUT(request('PUT', { id: 5, onSale: true }))

    expect(await res.json()).toEqual({ id: 5 })
    expect(updateShopOfferMock).toHaveBeenCalledWith(
      { id: 5, onSale: true },
      root
    )
  })

  it.each([
    [{ id: 5 }, '没有需要保存的修改'],
    [{ id: 5, stock: 3 }, '页面版本已过期, 请刷新后重试'],
    [{ id: 2147483648, price: 1 }, '商品 ID 无效']
  ])('schema 拦下的请求不进服务: %j', async (body, message) => {
    const res = await PUT(request('PUT', body))

    expect(await res.json()).toBe(message)
    expect(updateShopOfferMock).not.toHaveBeenCalled()
  })
})
