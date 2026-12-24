import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import type { Mock } from 'vitest'

const {
  parsePostMock,
  parsePutMock,
  verifyHeaderCookieMock,
  gameFindUniqueMock,
  transactionMock,
  relationFindManyMock,
  relationCreateManyMock,
  relationDeleteManyMock,
  enqueueOutboxMock,
  queueSearchSyncMock,
  invalidateListCacheMock,
  invalidateContentCacheMock,
  readItemsMock,
  tx
} = vi.hoisted(() => {
  const relationFindManyMock = vi.fn()
  const relationCreateManyMock = vi.fn()
  const relationDeleteManyMock = vi.fn()
  return {
    parsePostMock: vi.fn(),
    parsePutMock: vi.fn(),
    verifyHeaderCookieMock: vi.fn(),
    gameFindUniqueMock: vi.fn(),
    transactionMock: vi.fn(),
    relationFindManyMock,
    relationCreateManyMock,
    relationDeleteManyMock,
    enqueueOutboxMock: vi.fn(),
    queueSearchSyncMock: vi.fn(),
    invalidateListCacheMock: vi.fn(),
    invalidateContentCacheMock: vi.fn(),
    readItemsMock: vi.fn(),
    tx: {
      game_company_relation: {
        all: relationFindManyMock,
        createAndCount: relationCreateManyMock,
        deleteAndCount: relationDeleteManyMock
      }
    }
  }
})

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParsePostBody: parsePostMock,
  kunParsePutBody: parsePutMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { first: gameFindUniqueMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/search/sync', () => ({
  enqueueSearchOutbox: enqueueOutboxMock,
  queueSearchSync: queueSearchSyncMock
}))

vi.mock('~/server/company/cache', () => ({
  invalidateCompanyListCache: invalidateListCacheMock
}))

vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCache: invalidateContentCacheMock
}))

vi.mock('~/app/api/game/_queries', () => ({
  getGameCompanyItems: readItemsMock
}))

import { POST, PUT } from '~/app/api/game/introduction/company/route'

const INPUT = { gameId: 42, companyId: [7, 8] }
const UNIQUE_ID = 'abcd1234'
const ITEMS = [
  { id: 7, name: 'A', count: 3, alias: [] },
  { id: 9, name: 'B', count: 1, alias: [] }
]
const request = new Request('http://localhost') as unknown as Parameters<
  typeof POST
>[0]

type RouteHandler = typeof POST

beforeEach(() => {
  vi.resetAllMocks()
  parsePostMock.mockResolvedValue(INPUT)
  parsePutMock.mockResolvedValue(INPUT)
  verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 3 })
  gameFindUniqueMock.mockResolvedValue({ unique_id: UNIQUE_ID })
  transactionMock.mockImplementation(
    async (fn: (client: typeof tx) => unknown) => fn(tx)
  )
  relationFindManyMock.mockResolvedValue([])
  relationCreateManyMock.mockResolvedValue(2)
  relationDeleteManyMock.mockResolvedValue(2)
  enqueueOutboxMock.mockResolvedValue(undefined)
  invalidateListCacheMock.mockResolvedValue(undefined)
  invalidateContentCacheMock.mockResolvedValue(undefined)
  readItemsMock.mockResolvedValue(ITEMS)
})

// 四个关联变更 handler(company/tag 各 POST+PUT)共用同一套编排契约,
// 抽 helper 后任何一处漂移都会在这里变红
const describeOrchestrationContract = (
  label: string,
  handler: RouteHandler,
  parseMock: Mock,
  makeChanged: () => void,
  makeUnchanged: () => void
) => {
  describe(`${label} 公共编排`, () => {
    it('解析失败直接回错误串, 不查游戏', async () => {
      parseMock.mockResolvedValue('会社 ID 必须为数字')
      const res = await handler(request)
      expect(await res.json()).toBe('会社 ID 必须为数字')
      // 解析必须先于鉴权: 否则未登录用户提交非法 body 会收到'用户未登录'而非校验消息
      expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
      expect(gameFindUniqueMock).not.toHaveBeenCalled()
    })

    it('未登录返回 用户未登录', async () => {
      verifyHeaderCookieMock.mockResolvedValue(null)
      const res = await handler(request)
      expect(await res.json()).toBe('用户未登录')
      expect(gameFindUniqueMock).not.toHaveBeenCalled()
    })

    it('role 低于 3 返回管理员提示', async () => {
      verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 2 })
      const res = await handler(request)
      expect(await res.json()).toBe('本页面仅管理员可访问')
      expect(transactionMock).not.toHaveBeenCalled()
    })

    it('游戏不存在返回 未找到 Galgame, 不进事务', async () => {
      gameFindUniqueMock.mockResolvedValue(null)
      const res = await handler(request)
      expect(await res.json()).toBe('未找到 Galgame')
      expect(transactionMock).not.toHaveBeenCalled()
      expect(readItemsMock).not.toHaveBeenCalled()
    })

    it('有变更时失效两处缓存并触发搜索同步', async () => {
      makeChanged()
      const res = await handler(request)
      // 回传当前完整的关联列表, 不是本次请求涉及的那几项
      expect(await res.json()).toEqual({ items: ITEMS })
      expect(readItemsMock).toHaveBeenCalledWith(INPUT.gameId)
      expect(gameFindUniqueMock).toHaveBeenCalledWith({
        where: { id: INPUT.gameId },
        select: { unique_id: true }
      })
      expect(invalidateListCacheMock).toHaveBeenCalledTimes(1)
      expect(queueSearchSyncMock).toHaveBeenCalledWith(INPUT.gameId)
      expect(invalidateContentCacheMock).toHaveBeenCalledWith(UNIQUE_ID)
    })

    it('无变更时三处缓存均不失效, 也不入搜索出箱', async () => {
      makeUnchanged()
      const res = await handler(request)
      // 没有变化也回传列表: 客户端据此校准草稿 (例如对方已先一步删掉)
      expect(await res.json()).toEqual({ items: ITEMS })
      expect(readItemsMock).toHaveBeenCalledWith(INPUT.gameId)
      expect(invalidateListCacheMock).not.toHaveBeenCalled()
      expect(queueSearchSyncMock).not.toHaveBeenCalled()
      expect(invalidateContentCacheMock).not.toHaveBeenCalled()
      expect(enqueueOutboxMock).not.toHaveBeenCalled()
    })

    it('详情缓存失效抛错不影响返回', async () => {
      makeChanged()
      invalidateContentCacheMock.mockRejectedValue(new Error('redis down'))
      const res = await handler(request)
      expect(await res.json()).toEqual({ items: ITEMS })
    })
  })
}

describeOrchestrationContract(
  'POST',
  POST,
  parsePostMock,
  () => relationFindManyMock.mockResolvedValue([]),
  () =>
    relationFindManyMock.mockResolvedValue([
      { company_id: 7 },
      { company_id: 8 }
    ])
)

describeOrchestrationContract(
  'PUT',
  PUT,
  parsePutMock,
  () =>
    relationFindManyMock.mockResolvedValue([
      { company_id: 7 },
      { company_id: 8 }
    ]),
  () => relationFindManyMock.mockResolvedValue([])
)

describe('会社关联事务体', () => {
  it('POST 只新增尚未关联的会社并事务内入队', async () => {
    relationFindManyMock.mockResolvedValue([{ company_id: 7 }])
    await POST(request)
    expect(relationCreateManyMock).toHaveBeenCalledWith({
      data: [{ game_id: 42, company_id: 8 }]
    })
    expect(relationDeleteManyMock).not.toHaveBeenCalled()
    expect(enqueueOutboxMock).toHaveBeenCalledWith(kunTxDouble(tx), 42)
  })

  it('PUT 只删除确实存在的关联并事务内入队', async () => {
    relationFindManyMock.mockResolvedValue([{ company_id: 8 }])
    await PUT(request)
    expect(relationDeleteManyMock).toHaveBeenCalledWith({
      where: { game_id: 42, company_id: { in: [8] } }
    })
    expect(relationCreateManyMock).not.toHaveBeenCalled()
    expect(enqueueOutboxMock).toHaveBeenCalledWith(kunTxDouble(tx), 42)
  })
})
