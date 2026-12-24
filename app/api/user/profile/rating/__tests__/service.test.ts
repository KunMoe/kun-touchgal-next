import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_rating: {
      all: findManyMock,
      count: countMock
    }
  })
)

import { getUserGameRating } from '~/app/api/user/profile/rating/service'
import { kunModels } from '~/prisma/builder'
import { whereOf } from '~/prisma/__tests__/support/queryShape'
import { visibleWhere } from '~/server/content/visibility'

const input = { uid: 42, page: 1, limit: 10 }

const ratingRow = (likes: number) => ({
  id: 1,
  game: { unique_id: 'abcd1234', name: '游戏' },
  recommend: 'recommend',
  overall: 8,
  play_status: 'finished',
  short_summary: '',
  spoiler_level: 'none',
  created: new Date('2026-01-01T00:00:00.000Z'),
  like: likes
})

beforeEach(() => {
  vi.resetAllMocks()
  findManyMock.mockResolvedValue([])
  countMock.mockResolvedValue(0)
})

describe('用户评价列表', () => {
  it.each([42, 9])(
    '只查页面用户的评价, 可见性按访问者 (%i) 判',
    async (uid) => {
      const viewer = { uid, role: 1 }
      await getUserGameRating(input, viewer)

      expect(findManyMock.mock.calls[0][0].where).toEqual({
        user_id: 42,
        ...whereOf(kunModels.game_rating, visibleWhere('rating', viewer))
      })
      expect(countMock.mock.calls[0][0]).toEqual({
        where: findManyMock.mock.calls[0][0].where
      })
    }
  )

  it('点赞数映射到 like', async () => {
    findManyMock.mockResolvedValue([ratingRow(5)])
    countMock.mockResolvedValue(1)

    const { ratings } = await getUserGameRating(input, { uid: 9, role: 1 })

    expect(findManyMock.mock.calls[0][0].include.like).toEqual({ count: true })
    expect(ratings[0].like).toBe(5)
  })
})
