import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'

const {
  findUniqueMock,
  createMock,
  transactionMock,
  recomputeMock,
  preScreenMock,
  createTaskMock,
  invalidateContentMock
} = vi.hoisted(() => ({
  findUniqueMock: vi.fn(),
  createMock: vi.fn(),
  transactionMock: vi.fn(),
  recomputeMock: vi.fn(async () => undefined),
  preScreenMock: vi.fn(),
  createTaskMock: vi.fn(async () => undefined),
  invalidateContentMock: vi.fn(async () => undefined)
}))

const tx = { game_rating: { create: createMock } }

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_rating: { first: findUniqueMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/game/rating/stat', () => ({
  recomputeGameRatingStat: recomputeMock
}))

vi.mock('~/server/moderation/submit', () => ({
  enqueueTextModeration: createTaskMock,
  planTextModeration: preScreenMock
}))

vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCache: invalidateContentMock
}))

import { createGameRating } from '~/app/api/game/rating/create'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

const created = new Date('2026-01-01T00:00:00.000Z')

beforeEach(() => {
  vi.clearAllMocks()
  transactionMock.mockImplementation(
    async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)
  )
  preScreenMock.mockResolvedValue({
    intercept: false,
    queue: false,
    dryRun: false
  })
})

describe('createGameRating 缓存失效 (M-05)', () => {
  it('新增评分在事务提交后按 unique_id 失效游戏详情缓存', async () => {
    findUniqueMock.mockResolvedValue(null)
    createMock.mockResolvedValue({
      id: 1,
      game_id: 10,
      user_id: 7,
      recommend: 'yes',
      overall: 8,
      play_status: 1,
      short_summary: 's',
      spoiler_level: 0,
      status: 0,
      created,
      updated: created,
      game: { unique_id: 'ratingpa' },
      user: { id: 7, name: 'u', avatar: '' },
      like: { total: 0, mine: [] }
    })

    const result = await createGameRating(
      {
        gameId: 10,
        recommend: 'yes',
        overall: 8,
        playStatus: 'played',
        shortSummary: 's',
        spoilerLevel: 'none'
      },
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(recomputeMock).toHaveBeenCalledWith(10, kunTxDouble(tx))
    expect(invalidateContentMock).toHaveBeenCalledWith('ratingpa')
    expect(result).toMatchObject({ id: 1, uniqueId: 'ratingpa' })
  })
})
