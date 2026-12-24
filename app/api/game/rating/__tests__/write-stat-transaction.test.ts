import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import {
  foreignKeyViolation,
  uniqueViolation
} from '~/prisma/__tests__/support/dbErrors'

const {
  findUniqueMock,
  transactionMock,
  createMock,
  recomputeOneMock,
  planTextModerationMock,
  enqueueTextModerationMock
} = vi.hoisted(() => ({
  findUniqueMock: vi.fn(),
  transactionMock: vi.fn(),
  createMock: vi.fn(),
  recomputeOneMock: vi.fn(),
  planTextModerationMock: vi.fn(),
  enqueueTextModerationMock: vi.fn()
}))

const events: string[] = []
const transactionClient = {
  game_rating: {
    create: createMock
  }
}

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_rating: { first: findUniqueMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/game/rating/stat', () => ({
  recomputeGameRatingStat: recomputeOneMock
}))

vi.mock('~/server/moderation/submit', () => ({
  MODERATION_SKIP: { queue: false, intercept: false, dryRun: false },
  planTextModeration: planTextModerationMock,
  enqueueTextModeration: enqueueTextModerationMock
}))

import { ratingSubject } from '~/server/moderation/subject'
import { createGameRating } from '~/app/api/game/rating/create'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

const ratingInput = {
  recommend: 'yes',
  overall: 8,
  playStatus: 'finished_main',
  shortSummary: 'summary',
  spoilerLevel: 'none'
}
const createInput = { gameId: 10, ...ratingInput }
const created = new Date('2026-01-01T00:00:00.000Z')
const rating = {
  id: 5,
  game_id: 10,
  user_id: 7,
  recommend: 'yes',
  overall: 8,
  play_status: 'finished_main',
  short_summary: 'summary',
  spoiler_level: 'none',
  status: 0,
  created,
  updated: created,
  game: { unique_id: 'game-10' },
  user: { id: 7, name: 'user', avatar: 'avatar' },
  like: { total: 0, mine: [] }
}

beforeEach(() => {
  vi.clearAllMocks()
  events.length = 0
  createMock.mockResolvedValue(rating)
  planTextModerationMock.mockResolvedValue({
    queue: false,
    intercept: false,
    dryRun: false
  })
  enqueueTextModerationMock.mockResolvedValue(undefined)
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) => {
      events.push('transaction-start')
      try {
        const result = await callback(transactionClient)
        events.push('transaction-commit')
        return result
      } catch (error) {
        events.push('transaction-rollback')
        throw error
      }
    }
  )
  recomputeOneMock.mockImplementation(
    async (gameId: number, tx: typeof transactionClient) => {
      expect(gameId).toBe(10)
      expect(tx).toBe(kunTxDouble(transactionClient))
      events.push('recompute')
    }
  )
})

describe('public game rating write transactions', () => {
  it('recomputes rating stats before the create transaction commits', async () => {
    findUniqueMock.mockResolvedValueOnce(null)

    await createGameRating(createInput, kunTestActor({ uid: 7, role: 2 }))

    expect(recomputeOneMock).toHaveBeenCalledWith(
      10,
      kunTxDouble(transactionClient)
    )
    expect(events).toEqual([
      'transaction-start',
      'recompute',
      'transaction-commit'
    ])
  })

  it('rolls back create when rating-stat recomputation fails', async () => {
    findUniqueMock.mockResolvedValueOnce(null)
    recomputeOneMock.mockRejectedValueOnce(new Error('rating stat failed'))

    await expect(
      createGameRating(createInput, kunTestActor({ uid: 7, role: 2 }))
    ).rejects.toThrow('rating stat failed')
    expect(events).toEqual(['transaction-start', 'transaction-rollback'])
  })

  it('创建评价时把调用者角色透传给审核预筛', async () => {
    findUniqueMock.mockResolvedValueOnce(null)

    const actor = kunTestActor({ uid: 7, role: 3 })
    await createGameRating(createInput, actor)

    expect(planTextModerationMock).toHaveBeenCalledWith(
      ratingSubject('summary'),
      { actor }
    )
    // 透传的就是调用方给的操作者 (同一对象)
    expect(planTextModerationMock.mock.calls[0][1].actor).toBe(actor)
  })

  it('并发重复评价撞唯一约束时返回业务错误而非抛出', async () => {
    findUniqueMock.mockResolvedValueOnce(null)
    createMock.mockRejectedValueOnce(uniqueViolation())

    await expect(
      createGameRating(createInput, kunTestActor({ uid: 7, role: 2 }))
    ).resolves.toBe('您已经评价过该游戏')
    expect(events).toEqual(['transaction-start', 'transaction-rollback'])
  })

  it('游戏外键失效时返回未找到 Galgame', async () => {
    findUniqueMock.mockResolvedValueOnce(null)
    createMock.mockRejectedValueOnce(foreignKeyViolation())

    await expect(
      createGameRating(createInput, kunTestActor({ uid: 7, role: 2 }))
    ).resolves.toBe('未找到 Galgame')
  })

  it('无关的数据库错误继续抛出', async () => {
    findUniqueMock.mockResolvedValueOnce(null)
    createMock.mockRejectedValueOnce(new Error('connection lost'))

    await expect(
      createGameRating(createInput, kunTestActor({ uid: 7, role: 2 }))
    ).rejects.toThrow('connection lost')
  })
})
