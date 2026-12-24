import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  countMock,
  rootFindManyMock,
  likeFindManyMock,
  queryRawMock,
  resourceFindFirstMock
} = vi.hoisted(() => ({
  countMock: vi.fn(),
  rootFindManyMock: vi.fn(),
  likeFindManyMock: vi.fn(),
  queryRawMock: vi.fn(),
  resourceFindFirstMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { first: async () => ({ id: 10 }) },
    game_comment: {
      count: countMock,
      all: rootFindManyMock,
      updateAndCount: vi.fn(async () => 1)
    },
    user_game_comment_like_relation: {
      all: likeFindManyMock
    },
    game_resource: { first: resourceFindFirstMock },
    query: queryRawMock
  })
)

vi.mock('~/server/render/profiles', () => ({
  KUN_MARKDOWN_PROFILES: { comment: { version: 1 } }
}))

vi.mock('~/server/render/renderKunMarkdown', () => ({
  renderKunMarkdown: vi.fn(async (_profile: string, markdown: string) => ({
    ok: true,
    html: `<p>${markdown}</p>`,
    version: 1
  }))
}))

// 直通缓存层, 使断言只针对查询构造
vi.mock('~/server/game/comment/cache', () => ({
  withGameCommentPageCache: vi.fn(
    async (
      _gameId: number,
      _resourceId: number | null,
      _page: number,
      _limit: number,
      query: () => Promise<unknown>
    ) => query()
  ),
  invalidateGameCommentCache: vi.fn()
}))

import { getGameComment } from '~/app/api/game/comment/get'
import { matchesContentWhere } from '~/app/api/utils/__tests__/contentWhere'

// 资源评论区关闭时 getGameComment 返回文案; 取分页的用例里资源恒可见
const getPage = async (...args: Parameters<typeof getGameComment>) => {
  const result = await getGameComment(...args)
  if (typeof result === 'string') {
    throw new Error(result)
  }
  return result
}

const viewer = { uid: 7, role: 1 }

beforeEach(() => {
  vi.clearAllMocks()
  // where.status === 1 是 bypass 检查 (用户自己的待审评论数), 其余计数返回 1
  countMock.mockImplementation(
    async ({ where }: { where: { status?: number } }) =>
      where.status === 1 ? 0 : 1
  )
  rootFindManyMock.mockResolvedValue([])
  likeFindManyMock.mockResolvedValue([])
  queryRawMock.mockResolvedValue([])
  resourceFindFirstMock.mockResolvedValue({ id: 5 })
})

describe('getGameComment 资源维度过滤', () => {
  it('游戏评论区的根评论查询过滤 resource_id IS NULL', async () => {
    await getGameComment({ gameId: 10, page: 1, limit: 10 }, viewer)

    expect(rootFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          game_id: 10,
          parent_id: null,
          resource_id: null
        })
      })
    )
  })

  it('资源评论区的根评论查询过滤对应 resource_id', async () => {
    await getGameComment(
      { gameId: 10, resourceId: 5, page: 1, limit: 10 },
      viewer
    )

    expect(rootFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          game_id: 10,
          parent_id: null,
          resource_id: 5
        })
      })
    )
  })

  it('commentId 深链的目标评论不属于请求上下文时回退请求页', async () => {
    // 目标评论的根属于资源 5 的评论区, 但请求的是游戏评论区
    queryRawMock.mockResolvedValueOnce([
      {
        id: 100,
        game_id: 10,
        parent_id: null,
        resource_id: 5,
        created: new Date('2026-01-01T00:00:00.000Z')
      }
    ])

    const result = await getPage(
      { gameId: 10, page: 3, limit: 10, commentId: 100 },
      viewer
    )

    expect(result.currentPage).toBe(3)
  })

  it('commentId 深链在同一资源评论区内正常换算页码', async () => {
    queryRawMock.mockResolvedValueOnce([
      {
        id: 100,
        game_id: 10,
        parent_id: null,
        resource_id: 5,
        created: new Date('2026-01-01T00:00:00.000Z')
      }
    ])
    // 定位 count = 0 → 第 1 页; bypass 检查仍返回 0
    countMock.mockImplementation(
      async ({ where }: { where: { status?: number; AND?: unknown } }) => {
        if (where.status === 1) {
          return 0
        }
        return where.AND ? 0 : 1
      }
    )

    const result = await getPage(
      { gameId: 10, resourceId: 5, page: 3, limit: 10, commentId: 100 },
      viewer
    )

    expect(result.currentPage).toBe(1)
    // 换算页码的 count 也限定在资源维度
    expect(countMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ resource_id: 5, parent_id: null })
      })
    )
  })
})

// X02-04: 评论区随所属资源关闭。资源被隐藏, 或待审而 viewer 既不是资源作者也不是管理员时,
// 这个资源的评论区 (分页与深链) 按不存在处理; 游戏评论区不受影响
describe('资源评论区随资源关闭', () => {
  it('资源对 viewer 不可见时返回未找到该资源, 不查评论', async () => {
    resourceFindFirstMock.mockResolvedValue(null)

    const result = await getGameComment(
      { gameId: 10, resourceId: 5, page: 1, limit: 10, commentId: 100 },
      viewer
    )

    expect(result).toBe('未找到该资源')
    expect(rootFindManyMock).not.toHaveBeenCalled()
    expect(queryRawMock).not.toHaveBeenCalled()
  })

  it.each([
    ['公开的资源', { status: 0, user_id: 9 }, true],
    ['隐藏的资源', { status: 1, user_id: 9 }, false],
    ['他人待审的资源', { status: 3, user_id: 9 }, false],
    ['他人待初审的资源', { status: 2, user_id: 9 }, false],
    ['自己待审的资源', { status: 3, user_id: 7 }, true],
    ['别的游戏下的资源', { status: 0, user_id: 9, game_id: 11 }, false]
  ])('按 viewer 的资源可见性与所属游戏查资源: %s', async (_name, row, open) => {
    await getGameComment(
      { gameId: 10, resourceId: 5, page: 1, limit: 10 },
      viewer
    )

    const [{ where }] = resourceFindFirstMock.mock.calls[0]
    expect(matchesContentWhere(where, { id: 5, game_id: 10, ...row })).toBe(
      open
    )
  })

  it('游戏评论区不查资源', async () => {
    await getGameComment({ gameId: 10, page: 1, limit: 10 }, viewer)

    expect(resourceFindFirstMock).not.toHaveBeenCalled()
  })
})
