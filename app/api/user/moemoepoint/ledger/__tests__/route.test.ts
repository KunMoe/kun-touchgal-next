import { beforeEach, describe, expect, it, vi } from 'vitest'

const { verifyHeaderCookieMock, findManyMock, countMock } = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    point_ledger: { all: findManyMock, count: countMock }
  })
)

import { GET } from '~/app/api/user/moemoepoint/ledger/route'

const request = (query: string) =>
  new Request(
    `http://localhost/api/user/moemoepoint/ledger?${query}`
  ) as unknown as Parameters<typeof GET>[0]

beforeEach(() => {
  vi.resetAllMocks()
  findManyMock.mockResolvedValue([])
  countMock.mockResolvedValue(0)
})

describe('GET /api/user/moemoepoint/ledger', () => {
  it('游客: 回「用户未登录」, 不查流水', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    const response = await GET(request('page=1&limit=10'))

    await expect(response.json()).resolves.toBe('用户未登录')
    expect(findManyMock).not.toHaveBeenCalled()
    expect(countMock).not.toHaveBeenCalled()
  })

  it('登录用户只查自己的: 查询串里带别人的 uid 也不理', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, role: 1 })
    findManyMock.mockResolvedValue([
      {
        id: 3,
        delta: 5,
        reason: 'check_in',
        created: new Date('2026-12-12T00:00:00.000Z')
      }
    ])
    countMock.mockResolvedValue(1)

    const response = await GET(request('page=1&limit=10&uid=99'))

    await expect(response.json()).resolves.toEqual({
      entries: [
        {
          id: 3,
          delta: 5,
          reason: 'check_in',
          created: '2026-12-12T00:00:00.000Z'
        }
      ],
      total: 1
    })
    expect(findManyMock.mock.calls[0][0].where).toEqual({ user_id: 7 })
    expect(countMock.mock.calls[0][0].where).toEqual({ user_id: 7 })
  })

  it('每页超过 50 条: 回校验文案, 不查流水', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, role: 1 })

    const response = await GET(request('page=1&limit=51'))

    await expect(response.json()).resolves.toBe('每页数量须为 1～50 的整数')
    expect(findManyMock).not.toHaveBeenCalled()
  })
})
