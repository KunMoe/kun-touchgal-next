import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, findFirstMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  findFirstMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch_rating: {
      findMany: findManyMock,
      findFirst: findFirstMock,
      count: countMock
    }
  }
}))

import { getPatchRating } from '~/app/api/patch/rating/get'
import { visibleWhere } from '~/server/content/visibility'

const input = { patchId: 10, page: 1, limit: 10, onlyWithShortSummary: false }

const ratingRow = (likes: number, overrides: Record<string, unknown> = {}) => ({
  id: 1,
  patch: { unique_id: 'abcd1234' },
  recommend: 'recommend',
  overall: 8,
  play_status: 'finished',
  short_summary: '',
  spoiler_level: 'none',
  status: 0,
  like: [],
  _count: { like: likes },
  user_id: 3,
  patch_id: 10,
  created: new Date('2026-01-01T00:00:00.000Z'),
  updated: new Date('2026-01-01T00:00:00.000Z'),
  user: { id: 3, name: '用户3', avatar: '' },
  ...overrides
})

beforeEach(() => {
  vi.resetAllMocks()
  findManyMock.mockResolvedValue([])
  findFirstMock.mockResolvedValue(null)
  countMock.mockResolvedValue(0)
})

// 关系 _count 会被 Prisma 编译成点赞表整表 GROUP BY (C15), 必须带 patch_id 过滤才能走索引
describe('评价点赞计数限定在本 patch 内', () => {
  it('_count 带 patch_rating.patch_id 过滤', async () => {
    await getPatchRating(input, { uid: 7, role: 1 })

    expect(findManyMock.mock.calls[0][0].include._count).toEqual({
      select: { like: { where: { patch_rating: { patch_id: 10 } } } }
    })
  })

  it('游客视角同样按 patch_id 过滤', async () => {
    await getPatchRating(input, { uid: 0, role: 0 })

    expect(findManyMock.mock.calls[0][0].include._count).toEqual({
      select: { like: { where: { patch_rating: { patch_id: 10 } } } }
    })
  })

  it('计数映射到 likeCount', async () => {
    findManyMock.mockResolvedValue([ratingRow(5)])
    countMock.mockResolvedValue(1)

    const { ratings } = await getPatchRating(input, { uid: 7, role: 1 })

    expect(ratings[0].likeCount).toBe(5)
  })
})

describe('评价深链 targetRatingId 解析', () => {
  const viewer = { uid: 7, role: 1 }

  it('目标已在第 1 页内时不补查也不改变顺序', async () => {
    findManyMock.mockResolvedValue([
      ratingRow(2, { id: 30 }),
      ratingRow(1, { id: 20 })
    ])
    countMock.mockResolvedValue(2)

    const result = await getPatchRating(
      { ...input, targetRatingId: 20 },
      viewer
    )

    expect(findFirstMock).not.toHaveBeenCalled()
    expect(result.ratings.map((r) => r.id)).toEqual([30, 20])
    expect(result.total).toBe(2)
  })

  it('目标在第 1 页外时按同 patch 与可见性口径补查并置顶', async () => {
    findManyMock.mockResolvedValue([
      ratingRow(2, { id: 30, short_summary: '最新' }),
      ratingRow(1, { id: 29, short_summary: '次新' })
    ])
    findFirstMock.mockResolvedValue(
      ratingRow(4, { id: 5, short_summary: '', like: [{ id: 1 }] })
    )
    countMock.mockResolvedValue(25)

    const result = await getPatchRating(
      { ...input, onlyWithShortSummary: true, targetRatingId: 5 },
      viewer
    )

    expect(findFirstMock).toHaveBeenCalledTimes(1)
    expect(findFirstMock.mock.calls[0][0]).toMatchObject({
      where: {
        id: 5,
        patch_id: 10,
        AND: [visibleWhere('rating', viewer)]
      },
      include: {
        _count: {
          select: { like: { where: { patch_rating: { patch_id: 10 } } } }
        },
        like: { where: { user_id: 7 } }
      }
    })
    expect(result.ratings.map((r) => r.id)).toEqual([5, 30, 29])
    expect(result.ratings[0]).toMatchObject({
      id: 5,
      likeCount: 4,
      isLike: true
    })
    expect(result.total).toBe(25)
  })

  it('目标不可见时查不到且不置顶 (条件带可见性谓词)', async () => {
    const moderator = { uid: 5, role: 3 }
    findManyMock.mockResolvedValue([ratingRow(1, { id: 30 })])
    findFirstMock.mockResolvedValue(null)
    countMock.mockResolvedValue(1)

    const result = await getPatchRating(
      { ...input, targetRatingId: 99 },
      moderator
    )

    expect(findFirstMock.mock.calls[0][0].where).toEqual({
      id: 99,
      patch_id: 10,
      AND: [visibleWhere('rating', moderator)]
    })
    expect(result.ratings.map((r) => r.id)).toEqual([30])
    expect(result.total).toBe(1)
  })

  it('目标属于其他 patch 时不泄露、不置顶', async () => {
    findManyMock.mockResolvedValue([ratingRow(1, { id: 30 })])
    findFirstMock.mockResolvedValue(null)
    countMock.mockResolvedValue(1)

    const result = await getPatchRating(
      { ...input, patchId: 10, targetRatingId: 777 },
      viewer
    )

    expect(findFirstMock.mock.calls[0][0].where).toEqual({
      id: 777,
      patch_id: 10,
      AND: [visibleWhere('rating', viewer)]
    })
    expect(result.ratings.map((r) => r.id)).toEqual([30])
  })

  it('非第 1 页时不补查、不置顶', async () => {
    findManyMock.mockResolvedValue([ratingRow(1, { id: 15 })])
    countMock.mockResolvedValue(30)

    const result = await getPatchRating(
      { ...input, page: 2, targetRatingId: 5 },
      viewer
    )

    expect(findFirstMock).not.toHaveBeenCalled()
    expect(result.ratings.map((r) => r.id)).toEqual([15])
  })

  it('未传 targetRatingId 时不补查', async () => {
    findManyMock.mockResolvedValue([ratingRow(1, { id: 30 })])
    countMock.mockResolvedValue(1)

    await getPatchRating(input, viewer)

    expect(findFirstMock).not.toHaveBeenCalled()
  })
})
