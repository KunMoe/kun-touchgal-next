import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  parsePutBodyMock,
  verifyHeaderCookieMock,
  getRemoteIpMock,
  setKvIfAbsentMock,
  delKvMock,
  linkFindUniqueMock,
  gameUpdateMock,
  resourceUpdateMock,
  linkUpdateMock,
  transactionMock,
  invalidateListMock,
  invalidateDetailMock,
  kunLogMock
} = vi.hoisted(() => ({
  parsePutBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  getRemoteIpMock: vi.fn(),
  setKvIfAbsentMock: vi.fn(),
  delKvMock: vi.fn(),
  linkFindUniqueMock: vi.fn(),
  gameUpdateMock: vi.fn(),
  resourceUpdateMock: vi.fn(),
  linkUpdateMock: vi.fn(),
  transactionMock: vi.fn(),
  invalidateListMock: vi.fn(),
  invalidateDetailMock: vi.fn(),
  kunLogMock: vi.fn()
}))

const transactionClient = {
  game_resource_link: {
    first: linkFindUniqueMock,
    updateFirst: linkUpdateMock
  },
  game: { updateFirst: gameUpdateMock },
  game_resource: { updateFirst: resourceUpdateMock }
}

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParsePutBody: parsePutBodyMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/lib/http/getRemoteIp', () => ({
  getRemoteIp: getRemoteIpMock
}))

vi.mock('~/lib/redis', () => ({
  setKvIfAbsent: setKvIfAbsentMock,
  delKv: delKvMock
}))

vi.mock('~/server/resource/cache', () => ({
  invalidateResourceListCache: invalidateListMock
}))

vi.mock('~/server/game/resource/cache', () => ({
  invalidateGameResourceDetailCache: invalidateDetailMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    transaction: transactionMock
  })
)

vi.mock('~/lib/log.server', () => ({ kunLog: kunLogMock }))

import { PUT } from '~/app/api/game/resource/download/route'

const mockRequest = new Request('http://localhost') as unknown as Parameters<
  typeof PUT
>[0]

const validInput = { gameId: 10, resourceId: 5, linkId: 2 }
const matchingLink = { resource_id: 5, resource: { game_id: 10 } }

beforeEach(() => {
  vi.clearAllMocks()
  parsePutBodyMock.mockResolvedValue(validInput)
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99 })
  getRemoteIpMock.mockReturnValue('1.2.3.4')
  setKvIfAbsentMock.mockResolvedValue(true)
  delKvMock.mockResolvedValue(undefined)
  linkFindUniqueMock.mockResolvedValue(matchingLink)
  gameUpdateMock.mockResolvedValue({})
  resourceUpdateMock.mockResolvedValue({})
  linkUpdateMock.mockResolvedValue({})
  invalidateListMock.mockResolvedValue(undefined)
  invalidateDetailMock.mockResolvedValue(undefined)
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) =>
      callback(transactionClient)
  )
})

describe('PUT /api/game/resource/download', () => {
  it('合法链条时三张表各自增一次, 不失效共享缓存', async () => {
    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toEqual({})

    expect(gameUpdateMock).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { download: { increment: 1 } }
    })
    expect(resourceUpdateMock).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { download: { increment: 1 } }
    })
    expect(linkUpdateMock).toHaveBeenCalledWith({
      where: { id: 2 },
      data: { download: { increment: 1 } }
    })
    // 资源行 → 链接行 → game 行: game 行先写的话, 与锁着资源行再去改 game 行的路径互等
    // (真库复现在 server/db/__tests__/lockOrder.db.test.ts)
    expect([
      resourceUpdateMock.mock.invocationCallOrder[0],
      linkUpdateMock.mock.invocationCallOrder[0],
      gameUpdateMock.mock.invocationCallOrder[0]
    ]).toEqual(
      [
        resourceUpdateMock.mock.invocationCallOrder[0],
        linkUpdateMock.mock.invocationCallOrder[0],
        gameUpdateMock.mock.invocationCallOrder[0]
      ].sort((a, b) => a - b)
    )
    // 锁定豁免: 下载不失效共享缓存。详情内嵌的下载数没有界面消费方, 列表按下载数排序的
    // 那一类只靠 60 秒 TTL (server/cache/plan.ts 的 KUN_TTL_TOLERATED)。若有人恢复
    // 失效调用, 这几条断言变红提醒复议: 调的是这两个 helper 时前两条红; 调的是 mock 上
    // 没有的导出时, 错误抛在提交后的副作用里、被 kunTx 记成 tx.settle_failed, 第三条红
    expect(invalidateListMock).not.toHaveBeenCalled()
    expect(invalidateDetailMock).not.toHaveBeenCalled()
    expect(kunLogMock).not.toHaveBeenCalled()
  })

  it('去重命中时短路: 不查库、不自增、不失效缓存', async () => {
    setKvIfAbsentMock.mockResolvedValue(false)

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toEqual({})

    expect(transactionMock).not.toHaveBeenCalled()
    expect(gameUpdateMock).not.toHaveBeenCalled()
    expect(invalidateListMock).not.toHaveBeenCalled()
    expect(invalidateDetailMock).not.toHaveBeenCalled()
  })

  it('resource 不属于该 game 时拒绝, 不自增并释放去重槽', async () => {
    linkFindUniqueMock.mockResolvedValue({
      resource_id: 5,
      resource: { game_id: 999 }
    })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('资源不存在')

    expect(gameUpdateMock).not.toHaveBeenCalled()
    expect(resourceUpdateMock).not.toHaveBeenCalled()
    expect(linkUpdateMock).not.toHaveBeenCalled()
    expect(invalidateListMock).not.toHaveBeenCalled()
    expect(invalidateDetailMock).not.toHaveBeenCalled()
    expect(delKvMock).toHaveBeenCalledWith('download:dedup:u:99:2')
  })

  it('link 不属于该 resource 时拒绝并释放去重槽', async () => {
    linkFindUniqueMock.mockResolvedValue({
      resource_id: 7,
      resource: { game_id: 10 }
    })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('资源不存在')

    expect(gameUpdateMock).not.toHaveBeenCalled()
    expect(delKvMock).toHaveBeenCalledWith('download:dedup:u:99:2')
  })

  it('linkId 不存在时拒绝并释放去重槽', async () => {
    linkFindUniqueMock.mockResolvedValue(null)

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('资源不存在')
    expect(delKvMock).toHaveBeenCalledWith('download:dedup:u:99:2')
  })

  it('匿名请求以 IP 作为去重身份', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    await PUT(mockRequest)

    expect(setKvIfAbsentMock).toHaveBeenCalledWith(
      'download:dedup:ip:1.2.3.4:2',
      '1',
      expect.any(Number)
    )
  })

  it('已登录请求以 uid 作为去重身份', async () => {
    await PUT(mockRequest)

    expect(setKvIfAbsentMock).toHaveBeenCalledWith(
      'download:dedup:u:99:2',
      '1',
      expect.any(Number)
    )
  })
})
