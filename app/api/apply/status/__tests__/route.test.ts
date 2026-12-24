import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { verifyHeaderCookieMock, findUserMock, countMock, findPendingMock } =
  vi.hoisted(() => ({
    verifyHeaderCookieMock: vi.fn(),
    findUserMock: vi.fn(),
    countMock: vi.fn(),
    findPendingMock: vi.fn()
  }))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user: { first: findUserMock },
    game_resource: { count: countMock },
    creator_application: { first: findPendingMock }
  })
)

import { GET } from '~/app/api/apply/status/route'

const get = () => new NextRequest('http://localhost/api/apply/status')

beforeEach(() => {
  vi.resetAllMocks()
  findUserMock.mockResolvedValue({ role: 1 })
  countMock.mockResolvedValue(3)
  findPendingMock.mockResolvedValue(null)
})

// /apply 页、这个接口与提交共用 getCreatorEligibility: 接口只把访客交给它、原样回出判定
describe('GET /api/apply/status', () => {
  it('游客: 回 guest, 不查库', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    const response = await GET(get())

    await expect(response.json()).resolves.toEqual({ kind: 'guest' })
    expect(findUserMock).not.toHaveBeenCalled()
  })

  it('登录用户: 按会话里的 uid 判定, 角色读库', async () => {
    // 会话里是创作者, 库里已不是: 以库为准
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, role: 2, name: 'kun' })

    const response = await GET(get())

    await expect(response.json()).resolves.toEqual({
      kind: 'eligible',
      resourceCount: 3
    })
    expect(findUserMock).toHaveBeenCalledWith({
      where: { id: 7 },
      select: { role: true }
    })
  })
})
