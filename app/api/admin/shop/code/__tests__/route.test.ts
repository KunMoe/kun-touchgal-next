import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// 走真实的 kunRoute 与解析器: 能力门 (超级管理员)、请求体与 query 的 schema、操作者原样下传

const { verifyHeaderCookieMock, importShopCodesMock, clearShopCodesMock } =
  vi.hoisted(() => ({
    verifyHeaderCookieMock: vi.fn(),
    importShopCodesMock: vi.fn(),
    clearShopCodesMock: vi.fn()
  }))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))
vi.mock('~/app/api/admin/shop/code/service', () => ({
  importShopCodes: importShopCodesMock,
  clearShopCodes: clearShopCodesMock
}))

import { DELETE, POST } from '~/app/api/admin/shop/code/route'

const root = { uid: 1, role: 4, name: 'root' }

const post = (body: unknown) =>
  new NextRequest('http://localhost/api/admin/shop/code', {
    method: 'POST',
    body: JSON.stringify(body)
  })

const del = (query: string) =>
  new NextRequest(`http://localhost/api/admin/shop/code?${query}`, {
    method: 'DELETE'
  })

const importBody = { offerId: 7, text: 'AA-1\nBB-2', expiresOn: '2026-12-31' }

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue(root)
  importShopCodesMock.mockResolvedValue({
    submitted: 2,
    inserted: 2,
    skipped: 0
  })
  clearShopCodesMock.mockResolvedValue({ deleted: 1 })
})

describe('能力门: 只有超级管理员', () => {
  it.each([
    ['POST', () => POST(post(importBody))],
    ['DELETE', () => DELETE(del('offerId=7&scope=all'))]
  ])('%s: 管理员 (role 3) 被拒, 不碰服务', async (_method, call) => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 2, role: 3, name: 'mod' })

    const res = await call()

    expect(await res.json()).toBe('本页面仅超级管理员可访问')
    expect(importShopCodesMock).not.toHaveBeenCalled()
    expect(clearShopCodesMock).not.toHaveBeenCalled()
  })

  it('未登录被拒', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    expect(await (await POST(post(importBody))).json()).toBe('用户未登录')
    expect(importShopCodesMock).not.toHaveBeenCalled()
  })
})

describe('POST /api/admin/shop/code', () => {
  it('合法请求原样交给服务, 带上操作者', async () => {
    const res = await POST(post(importBody))

    expect(await res.json()).toEqual({ submitted: 2, inserted: 2, skipped: 0 })
    expect(importShopCodesMock).toHaveBeenCalledWith(importBody, root)
  })

  it.each([
    [{ ...importBody, expiresOn: '2026-02-30' }, '日期无效'],
    [{ ...importBody, codes: ['AA-1'] }, '页面版本已过期, 请刷新后重试'],
    [{ ...importBody, offerId: 2147483648 }, '商品 ID 无效']
  ])('schema 拦下的请求不进服务: %j', async (body, message) => {
    const res = await POST(post(body))

    expect(await res.json()).toBe(message)
    expect(importShopCodesMock).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/admin/shop/code', () => {
  it('入参从 query 读, offerId 转成整数', async () => {
    const res = await DELETE(del('offerId=7&scope=expired'))

    expect(await res.json()).toEqual({ deleted: 1 })
    expect(clearShopCodesMock).toHaveBeenCalledWith(
      { offerId: 7, scope: 'expired' },
      root
    )
  })

  it.each([
    ['offerId=7&scope=claimed', '清理范围无效'],
    ['offerId=7', '清理范围无效'],
    ['offerId=1.5&scope=all', '商品 ID 无效'],
    ['offerId=7&scope=all&force=1', '页面版本已过期, 请刷新后重试']
  ])('%s 返回业务错误, 不进服务', async (query, message) => {
    const res = await DELETE(del(query))

    expect(await res.json()).toBe(message)
    expect(clearShopCodesMock).not.toHaveBeenCalled()
  })
})
