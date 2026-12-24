import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findFirstMock, findManyMock, followFindUniqueMock } = vi.hoisted(
  () => ({
    findFirstMock: vi.fn(),
    findManyMock: vi.fn(),
    followFindUniqueMock: vi.fn()
  })
)

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_resource: { first: findFirstMock, all: findManyMock },
    user_follow_relation: { first: followFindUniqueMock }
  })
)

vi.mock('~/server/render/renderKunMarkdown', () => ({
  renderKunMarkdown: vi.fn(async (_profile: string, markdown: string) => ({
    ok: true,
    html: `<p>${markdown}</p>`,
    version: 1
  }))
}))

import { getGameResourceDetail } from '~/app/api/game/resource/detail'

const created = new Date('2026-01-01T00:00:00.000Z')
const resourceRow = {
  id: 5,
  name: 'res',
  section: 'galgame',
  note: 'note',
  download: 30,
  type: ['game'],
  language: ['zh-Hans'],
  platform: ['windows'],
  status: 0,
  user_id: 3,
  game_id: 10,
  created,
  updated: created,
  game: {
    id: 10,
    unique_id: 'game-10',
    name: 'Game',
    banner: 'https://img/banner.avif',
    view: 100,
    download: 50,
    type: ['pc'],
    language: ['zh-Hans'],
    platform: ['windows'],
    created,
    favorite_count: 4,
    resource_count: 2,
    comment_count: 6,
    rating_stat: { avg_overall: 8.55 },
    content_limit: 'sfw'
  },
  user: {
    id: 3,
    name: 'uploader',
    avatar: '',
    role: 1,
    game_resource: 2
  },
  links: [],
  like_by: { total: 1, mine: [] }
}

beforeEach(() => {
  vi.clearAllMocks()
  findFirstMock.mockResolvedValue(resourceRow)
  findManyMock.mockResolvedValue([])
  followFindUniqueMock.mockResolvedValue(null)
})

describe('getGameResourceDetail', () => {
  it('游客视角只可见 status=0 的资源', async () => {
    await getGameResourceDetail(5, null)

    expect(findFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 5, status: 0 }
      })
    )
  })

  it('登录用户可见公开资源与自己的待审核资源', async () => {
    await getGameResourceDetail(5, { uid: 3, role: 1 })

    expect(findFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 5,
          OR: [{ status: 0 }, { status: { in: [2, 3] }, user_id: 3 }]
        }
      })
    )
  })

  it('点赞数数全部点赞, 另外只取访客自己的那一行', async () => {
    await getGameResourceDetail(5, { uid: 7, role: 1 })

    expect(findFirstMock.mock.calls[0]?.[0].include.like_by).toStrictEqual({
      combine: {
        total: { count: true },
        mine: { where: { user_id: 7 }, select: { user_id: true } }
      }
    })
  })

  it('返回资源映射与所属游戏信息', async () => {
    const result = await getGameResourceDetail(5, null)

    expect(result).toEqual(
      expect.objectContaining({
        gameName: 'Game',
        contentLimit: 'sfw',
        resource: expect.objectContaining({
          id: 5,
          uniqueId: 'game-10',
          noteHtml: '<p>note</p>',
          download: 30,
          likeCount: 1,
          isLike: false
        }),
        galgame: expect.objectContaining({
          id: 10,
          uniqueId: 'game-10',
          banner: 'https://img/banner.avif',
          averageRating: 8.6,
          _count: { favorite_folder: 4, resource: 2, comment: 6 }
        })
      })
    )
  })

  it('viewer 已点赞时 isLike 为 true', async () => {
    findFirstMock.mockResolvedValue({
      ...resourceRow,
      like_by: { total: 1, mine: [{ user_id: 7 }] }
    })

    const result = await getGameResourceDetail(5, { uid: 7, role: 1 })

    expect(result?.resource.isLike).toBe(true)
  })

  it('其他资源按同 game 同 section 过滤且排除自身, 可见性口径与本资源一致', async () => {
    await getGameResourceDetail(5, null)

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          game_id: 10,
          section: 'galgame',
          id: { not: 5 },
          status: 0
        },
        orderBy: [{ created: 'desc' }],
        limit: 12
      })
    )
  })

  it('返回映射后的其他资源列表', async () => {
    findManyMock.mockResolvedValue([
      {
        id: 6,
        name: 'other',
        section: 'galgame',
        created,
        user: { name: 'uploader', avatar: '' }
      }
    ])

    const result = await getGameResourceDetail(5, null)

    expect(result?.otherResources).toEqual([
      {
        id: 6,
        name: 'other',
        section: 'galgame',
        created: created.toISOString(),
        user: { name: 'uploader', avatar: '' }
      }
    ])
  })

  it('viewer 已关注上传者时 isFollowingUploader 为 true, 仅对非本人查询关注关系', async () => {
    followFindUniqueMock.mockResolvedValue({ id: 99 })

    const result = await getGameResourceDetail(5, { uid: 7, role: 1 })

    expect(followFindUniqueMock).toHaveBeenCalledWith({
      where: { follower_id: 7, following_id: 3 },
      select: { id: true }
    })
    expect(result?.isFollowingUploader).toBe(true)
  })

  it('游客与上传者本人不查询关注关系', async () => {
    const guest = await getGameResourceDetail(5, null)
    const self = await getGameResourceDetail(5, { uid: 3, role: 1 })

    expect(followFindUniqueMock).not.toHaveBeenCalled()
    for (const result of [guest, self]) {
      expect(result?.isFollowingUploader).toBe(false)
    }
  })

  // 「不存在」与「对该视角不可见」不可区分, 都是 null; 文案与 404 由调用方决定
  it('资源不存在或不可见时返回 null, 不再查其他资源', async () => {
    findFirstMock.mockResolvedValue(null)

    const result = await getGameResourceDetail(5, null)

    expect(result).toBeNull()
    expect(findManyMock).not.toHaveBeenCalled()
  })
})
