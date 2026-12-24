import { beforeEach, describe, expect, it, vi } from 'vitest'

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)
const { gameContentMock } = vi.hoisted(() => ({ gameContentMock: vi.fn() }))

vi.mock('~/prisma/index', () => rec.module)
// submit.ts 读审核配置要连 Redis; 这里只用到它的 deletePendingModerationTasks
vi.mock('~/server/moderation/config', () => ({ getModerationConfig: vi.fn() }))
vi.mock('~/server/game/comment/cache', () => ({
  invalidateGameCommentCache: vi.fn()
}))
vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCacheByGameId: gameContentMock
}))
vi.mock('~/server/game/resource/cache', () => ({
  invalidateGameResourceDetailCache: vi.fn()
}))
vi.mock('~/server/resource/cache', () => ({
  invalidateResourceListCache: vi.fn()
}))
vi.mock('~/server/resource/pendingResourceCache', () => ({
  invalidateUserPendingResourceCache: vi.fn()
}))
vi.mock('~/server/content/comment/publish', () => ({
  onCommentPublished: vi.fn()
}))

import { lockingRead } from '~/server/db/__tests__/recordingTransaction'
import { kunTx } from '~/server/db/tx'
import {
  executeRatingRemoval,
  planRatingRemoval
} from '~/server/content/rating/remove'
import type {
  RatingRemovalGuard,
  RatingRemovalPlan
} from '~/server/content/rating/remove'

const GAME_LOCK = 'game.all FOR KEY SHARE'
const RATING_LOCK = 'game_rating.all FOR UPDATE'
const STAT_LOCK_PREFIX = 'execute: SELECT pg_advisory_xact_lock('
const STAT_UPSERT_PREFIX = 'execute: INSERT INTO game_rating_stat'

const row = (id: number, gameId: number, status = 0) => ({
  id,
  user_id: 7,
  game_id: gameId,
  status
})

const seed = (locked: ReturnType<typeof row>[]) => {
  rec.on(RATING_LOCK, locked)
}

// 统计重算的两条原生语句只看前缀
const shortLabels = () =>
  rec
    .labels()
    .map((label) =>
      label.startsWith(STAT_LOCK_PREFIX)
        ? 'stat.lock'
        : label.startsWith(STAT_UPSERT_PREFIX)
          ? 'stat.upsert'
          : label
    )

const remove = (
  ids: number[],
  guard?: RatingRemovalGuard,
  orphanReports: 'inline' | 'caller' = 'inline'
) =>
  kunTx('probe', async (ctx) => {
    const plan = await planRatingRemoval(ctx, ids, guard)
    const result = await executeRatingRemoval(ctx, plan, { orphanReports })
    return { plan, ...result }
  }) as Promise<{ plan: RatingRemovalPlan; deletedIds: number[] }>

beforeEach(() => {
  rec.reset()
  vi.resetAllMocks()
})

describe('评价删除的语句顺序', () => {
  it('锁 game → 锁评价行 → 删除 → 清任务与申诉 → 清孤儿举报 → 重算统计', async () => {
    seed([row(5, 10)])

    const { deletedIds } = await remove([5])

    expect(deletedIds).toEqual([5])
    expect(rec.attempts[0].committed).toBe(true)
    expect(shortLabels()).toEqual([
      GAME_LOCK,
      RATING_LOCK,
      'game_rating.deleteAndCount',
      'moderation_task.deleteAndCount',
      'moderation_appeal.deleteAndCount',
      'game_report.deleteAndCount',
      'stat.lock',
      'stat.upsert'
    ])
    expect(rec.argsOf('game_rating.deleteAndCount')).toEqual([
      { where: { id: { in: [5] } } }
    ])
    expect(rec.argsOf('moderation_task.deleteAndCount')).toEqual([
      {
        where: {
          content_type: 'rating',
          content_id: { in: [5] },
          status: { in: ['pending', 'manual'] }
        }
      }
    ])
    // 孤儿举报: 目标已被级联置空且仍未处理
    expect(rec.argsOf('game_report.deleteAndCount')).toEqual([
      { where: { target_type: 'rating', status: 0, rating_id: null } }
    ])
  })

  it('批量删除: 两类锁都按 id 升序, 一条语句锁整批', async () => {
    seed([row(1, 30), row(2, 10), row(3, 20)])

    await remove([3, 1, 2])

    const ids = { id: { in: [3, 1, 2] } }
    expect(rec.argsOf(GAME_LOCK)).toEqual([
      lockingRead(GAME_LOCK, { rating: { some: ids } })
    ])
    expect(rec.argsOf(RATING_LOCK)).toEqual([
      lockingRead(RATING_LOCK, ids, {
        id: true,
        user_id: true,
        game_id: true,
        status: true
      })
    ])
    expect(rec.argsOf('game_rating.deleteAndCount')).toEqual([
      { where: { id: { in: [1, 2, 3] } } }
    ])
  })

  // 统计只算公开评价 (status = 0)
  it('只对删除时公开的评价所在的游戏重算统计', async () => {
    seed([row(1, 10, 2), row(2, 10, 0), row(3, 20, 2), row(4, 30, 1)])

    await remove([1, 2, 3, 4])

    const statLock = rec
      .labels()
      .find((label) => label.startsWith(STAT_LOCK_PREFIX)) as string
    // 通告锁与重算的参数里只有游戏 10
    expect(rec.argsOf(statLock)).toEqual([[481002, '10']])
  })

  it('删掉的全是隐藏或待审评价时不重算统计', async () => {
    seed([row(1, 10, 2), row(2, 20, 1)])

    await remove([1, 2])

    expect(shortLabels()).not.toContain('stat.lock')
    expect(shortLabels()).not.toContain('stat.upsert')
  })

  // 举报处理要先把本次收集到的举报转为历史, 再由它自己清剩下的孤儿
  it("orphanReports 为 'caller' 时不清孤儿举报", async () => {
    seed([row(5, 10)])

    await remove([5], undefined, 'caller')

    expect(rec.labels()).not.toContain('game_report.deleteAndCount')
  })
})

describe('守卫在行锁下判定', () => {
  // 申诉驳回只删隐藏态: 不改统计, 所以不锁 game
  it('守卫不含公开态时不锁 game', async () => {
    seed([row(5, 10, 2)])

    const { deletedIds } = await remove([5], { statusIn: [2] })

    expect(deletedIds).toEqual([5])
    expect(shortLabels()).toEqual([
      RATING_LOCK,
      'game_rating.deleteAndCount',
      'moderation_task.deleteAndCount',
      'moderation_appeal.deleteAndCount',
      'game_report.deleteAndCount'
    ])
  })

  it.each([
    ['已恢复公开', 0],
    ['待审', 1]
  ])(
    '状态不在 statusIn 里 (%s) 时跳过: 不删除、不清理、不重算',
    async (_label, status) => {
      seed([row(5, 10, status)])

      const { plan, deletedIds } = await remove([5], { statusIn: [2] })

      expect(plan.rows).toEqual([])
      expect(plan.skipped).toEqual([{ id: 5, reason: 'status', status }])
      expect(deletedIds).toEqual([])
      // 内容保留时, 它的审核任务、申诉、举报都要留着
      expect(rec.labels()).toEqual([RATING_LOCK])
      expect(gameContentMock).not.toHaveBeenCalled()
    }
  )

  it('行已不存在时报 gone', async () => {
    seed([])

    const { plan } = await remove([5], { statusIn: [0] })

    expect(plan.skipped).toEqual([{ id: 5, reason: 'gone' }])
    expect(rec.labels()).toEqual([GAME_LOCK, RATING_LOCK])
  })

  it('ownerUid 不是作者时报 owner', async () => {
    seed([row(5, 10)])

    const { plan } = await remove([5], { statusIn: [0], ownerUid: 8 })

    expect(plan.skipped).toEqual([{ id: 5, reason: 'owner' }])
    expect(rec.labels()).toEqual([GAME_LOCK, RATING_LOCK])
  })

  // 后台删除不设守卫: 隐藏、待审的评价都能删
  it('不传守卫时任何状态都删, 并锁 game', async () => {
    seed([row(1, 10, 2), row(2, 10, 1), row(3, 10, 0)])

    const { plan, deletedIds } = await remove([1, 2, 3])

    expect(plan.skipped).toEqual([])
    expect(deletedIds).toEqual([1, 2, 3])
    expect(rec.labels()[0]).toBe(GAME_LOCK)
  })
})

describe('提交后的缓存失效由被删行的状态推导', () => {
  it('删除公开评价: 失效游戏详情缓存 (ratingSummary 变)', async () => {
    seed([row(5, 10), row(6, 20)])

    await remove([5, 6])

    expect(gameContentMock.mock.calls).toEqual([[[10, 20]]])
  })

  it('删除隐藏评价不失效缓存', async () => {
    seed([row(5, 10, 2)])

    await remove([5], { statusIn: [2] })

    expect(gameContentMock).not.toHaveBeenCalled()
  })

  it('统计重算失败时整个事务回滚, 不失效缓存', async () => {
    seed([row(5, 10)])
    rec.onRaw(/^INSERT INTO game_rating_stat/, () => {
      throw new Error('rating stat failed')
    })

    await expect(remove([5])).rejects.toThrow('rating stat failed')
    expect(rec.attempts[0].rolledBack).toBe(true)
    expect(gameContentMock).not.toHaveBeenCalled()
  })
})
