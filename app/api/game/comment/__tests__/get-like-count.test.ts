import { beforeEach, describe, expect, it, vi } from 'vitest'

const { countMock, findManyMock, queryRawMock } = vi.hoisted(() => ({
  countMock: vi.fn(),
  findManyMock: vi.fn(),
  queryRawMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { first: async () => ({ id: 10 }) },
    game_comment: {
      count: countMock,
      all: findManyMock
    },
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

// 资源评论区关闭时 getGameComment 返回文案; 这里的资源恒可见, 只取分页
const getPage = async (...args: Parameters<typeof getGameComment>) => {
  const result = await getGameComment(...args)
  if (typeof result === 'string') {
    throw new Error(result)
  }
  return result
}

// 游客视角: 不查 bypass 计数, 也不叠加 isLike
const guest = { uid: 0, role: 0 }

const commentRow = (id: number, parentId: number | null, likes: number) => ({
  id,
  content: `评论${id}`,
  content_html: `<p>评论${id}</p>`,
  content_html_version: 1,
  is_spoiler: false,
  status: 0,
  parent_id: parentId,
  user_id: 3,
  game_id: 10,
  created: new Date('2026-01-01T00:00:00.000Z'),
  updated: new Date('2026-01-01T00:00:00.000Z'),
  user: { id: 3, name: '用户3', avatar: '' },
  game: { unique_id: 'abcd1234' },
  like_by: likes
})

beforeEach(() => {
  vi.resetAllMocks()
  countMock.mockResolvedValue(1)
  findManyMock.mockResolvedValue([])
  queryRawMock.mockResolvedValue([])
})

describe('评论点赞计数', () => {
  it('根评论的点赞数映射到 likeCount', async () => {
    findManyMock.mockResolvedValueOnce([commentRow(1, null, 5)])

    const { comments } = await getPage(
      { gameId: 10, page: 1, limit: 10 },
      guest
    )

    expect(findManyMock.mock.calls[0][0].select.like_by).toEqual({
      count: true
    })
    expect(comments[0].likeCount).toBe(5)
  })

  it('后代评论的点赞数映射到回复的 likeCount', async () => {
    findManyMock
      .mockResolvedValueOnce([commentRow(1, null, 5)])
      .mockResolvedValueOnce([commentRow(99, 1, 3)])
    queryRawMock.mockResolvedValueOnce([{ id: 99 }])

    const { comments } = await getPage(
      { gameId: 10, page: 1, limit: 10 },
      guest
    )

    expect(findManyMock).toHaveBeenCalledTimes(2)
    expect(findManyMock.mock.calls[1][0].where).toMatchObject({
      id: { in: [99] }
    })
    expect(findManyMock.mock.calls[1][0].select.like_by).toEqual({
      count: true
    })
    expect(comments[0].reply[0].likeCount).toBe(3)
  })
})
