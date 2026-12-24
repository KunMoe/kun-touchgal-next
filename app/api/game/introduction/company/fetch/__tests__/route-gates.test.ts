import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { DependencyFailure } from '~/lib/resilience/failure'

const {
  verifyHeaderCookieMock,
  gameFindUniqueMock,
  companyFindManyMock,
  gatherMock,
  invalidateListMock,
  invalidateRelationMock,
  queueSearchSyncMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  gameFindUniqueMock: vi.fn(),
  companyFindManyMock: vi.fn(),
  gatherMock: vi.fn(),
  invalidateListMock: vi.fn(),
  invalidateRelationMock: vi.fn(),
  queueSearchSyncMock: vi.fn()
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { first: gameFindUniqueMock },
    game_company: { all: companyFindManyMock }
  })
)

// 外部抓取与会社落库由 gatherCompanies.test.ts 覆盖, 这里只钉路由闸门
vi.mock('~/app/api/game/introduction/company/_gatherCompanies', () => ({
  gatherAndEnsureGameCompanies: gatherMock
}))

vi.mock('~/server/company/cache', () => ({
  invalidateCompanyListCache: invalidateListMock
}))

vi.mock('~/app/api/game/introduction/_relationRoute', () => ({
  invalidateGameRelationCaches: invalidateRelationMock
}))

vi.mock('~/server/search/sync', () => ({
  queueSearchSync: queueSearchSyncMock
}))

import { POST } from '~/app/api/game/introduction/company/fetch/route'

const GAME_ID = 42
const COMPANIES = [{ id: 8, name: 'Key', count: 3, alias: ['键社'] }]

const asPayload = (role: number) => ({ uid: 7, name: 'kun', role })

const postRequest = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost/api/game/introduction/company/fetch', {
    method: 'POST',
    body: JSON.stringify(body)
  })

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue(asPayload(3))
  gameFindUniqueMock.mockResolvedValue({
    unique_id: 'abcd1234',
    vndb_id: 'v1',
    bangumi_id: null,
    steam_id: null,
    dlsite_code: ''
  })
  gatherMock.mockResolvedValue({ fetched: 1, changed: false, failures: [] })
  companyFindManyMock.mockResolvedValue(COMPANIES)
})

describe('POST /api/game/introduction/company/fetch 闸门 (company.manage)', () => {
  it('请求体非法时返回校验消息, 且解析先于鉴权不读会话', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await POST(postRequest({ gameId: 0 }))

    expect(await res.json()).toBe('游戏 ID 无效')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(gameFindUniqueMock).not.toHaveBeenCalled()
  })

  it('未登录返回 用户未登录, 不查库', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await POST(postRequest({ gameId: GAME_ID }))

    expect(await res.json()).toBe('用户未登录')
    expect(gameFindUniqueMock).not.toHaveBeenCalled()
  })

  // 拒绝文案与其他会社路由的 本页面仅管理员可访问 不同, 原样钉住
  it.each([1, 2])(
    'role %i 返回 您没有权限执行此操作, 不查库不抓取',
    async (role) => {
      verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
      const res = await POST(postRequest({ gameId: GAME_ID }))

      expect(await res.json()).toBe('您没有权限执行此操作')
      expect(gameFindUniqueMock).not.toHaveBeenCalled()
      expect(gatherMock).not.toHaveBeenCalled()
    }
  )

  it.each([3, 4])('role %i 通过闸门并完成抓取', async (role) => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
    const res = await POST(postRequest({ gameId: GAME_ID }))

    expect(await res.json()).toEqual({
      message: '成功关联 1 个会社',
      companies: COMPANIES
    })
    expect(gatherMock).toHaveBeenCalledTimes(1)
    expect(gatherMock.mock.calls[0][0]).toBe(GAME_ID)
  })
})

const failure = (
  dependency: DependencyFailure['dependency'],
  scope: DependencyFailure['scope']
) => new DependencyFailure({ dependency, scope, message: 'x' })

// 「来源出了问题」与「确实没有会社」原先是同一句话 (T56); 文案与编辑页抓取同出 integrationFailureMessage
describe('POST /api/game/introduction/company/fetch 文案', () => {
  it('一个会社名都没拿到: 有来源失败时逐个说明, 否则说没有', async () => {
    gatherMock.mockResolvedValueOnce({
      fetched: 0,
      changed: false,
      failures: [
        failure('vndb', 'transient'),
        failure('bangumi', 'misconfigured')
      ]
    })
    const failed = await POST(postRequest({ gameId: GAME_ID }))
    expect(await failed.json()).toBe(
      '未能获取到会社信息: VNDB API 请求失败; Bangumi 暂不可用, 请联系站长'
    )

    gatherMock.mockResolvedValueOnce({
      fetched: 0,
      changed: false,
      failures: []
    })
    const none = await POST(postRequest({ gameId: GAME_ID }))
    expect(await none.json()).toBe('未能从外部来源获取到会社信息')
  })

  it('部分来源失败时照常关联其余来源的会社, 并在提示里带上失败的来源', async () => {
    gatherMock.mockResolvedValueOnce({
      fetched: 1,
      changed: false,
      failures: [failure('steam', 'rate_limited')]
    })
    const res = await POST(postRequest({ gameId: GAME_ID }))

    expect(await res.json()).toEqual({
      message: '成功关联 1 个会社 (Steam 请求过于频繁, 请稍后重试)',
      companies: COMPANIES
    })
  })
})
