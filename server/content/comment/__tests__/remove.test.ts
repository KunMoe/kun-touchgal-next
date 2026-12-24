import { beforeEach, describe, expect, it, vi } from 'vitest'

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)
const { commentPageMock, gameContentMock } = vi.hoisted(() => ({
  commentPageMock: vi.fn(),
  gameContentMock: vi.fn()
}))

vi.mock('~/prisma/index', () => rec.module)
// submit.ts 读审核配置要连 Redis; 这里只用到它的 deletePendingModerationTasks
vi.mock('~/server/moderation/config', () => ({ getModerationConfig: vi.fn() }))
vi.mock('~/server/game/comment/cache', () => ({
  invalidateGameCommentCache: commentPageMock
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
  executeCommentRemoval,
  planCommentRemoval
} from '~/server/content/comment/remove'
import type {
  CommentRemovalGuard,
  CommentRemovalPlan
} from '~/server/content/comment/remove'

const LOCK = 'game_comment.all FOR UPDATE'
const SUBTREE =
  'query: WITH RECURSIVE subtree AS ( SELECT id FROM game_comment WHERE id = ANY(?) UNION SELECT gc.id FROM game_comment gc INNER JOIN subtree s ON gc.parent_id = s.id ) SELECT gc.id, gc.game_id, gc.resource_id, gc.status FROM game_comment gc WHERE gc.id IN (SELECT id FROM subtree) ORDER BY gc.id FOR UPDATE OF gc'
const GAME_LOCK = 'game.all FOR NO KEY UPDATE'
// 评论行之前先钉住 game 行 (server/db/locks.ts 的 pinGameRowsOfComments): 删游戏拿着 game 行
// 去级联删评论, 评论一侧不能先锁评论行再去改 game 行
const GAME_PIN = 'game.all FOR KEY SHARE'

const row = (
  id: number,
  status = 0,
  overrides: Record<string, unknown> = {}
) => ({ id, user_id: 7, game_id: 10, resource_id: null, status, ...overrides })

// 根的锁查询回 locked, 子树的「收集并加锁」回 subtree (缺省等于 locked)
const seed = (
  locked: ReturnType<typeof row>[],
  subtree: ReturnType<typeof row>[] = locked
) => {
  rec.on(LOCK, locked)
  rec.onRaw(/^WITH RECURSIVE subtree/, subtree)
  // cleanupCommentNotifications 按行反推收件人
  rec.on('game_comment.all', () =>
    subtree.map((item) => ({
      id: item.id,
      user_id: item.user_id,
      parent_id: null,
      resource_id: item.resource_id,
      parent: null,
      resource: null,
      game: { unique_id: 'game-10' }
    }))
  )
}

const remove = (
  ids: number[],
  guard?: CommentRemovalGuard,
  orphanReports: 'inline' | 'caller' = 'inline'
) =>
  kunTx('probe', async (ctx) => {
    const plan = await planCommentRemoval(ctx, ids, guard)
    const result = await executeCommentRemoval(ctx, plan, { orphanReports })
    return { plan, ...result }
  }) as Promise<{ plan: CommentRemovalPlan; deletedIds: number[] }>

beforeEach(() => {
  rec.reset()
  vi.resetAllMocks()
})

describe('评论删除的语句顺序', () => {
  it('钉住 game 行 → 锁根行 → 锁子树 (再收集一遍确认没有新行) → 锁 game 行 → 清通知 → 删根 → 清任务与申诉 → 清孤儿举报', async () => {
    seed([row(11)], [row(11), row(12)])

    const { deletedIds } = await remove([11])

    expect(deletedIds).toEqual([11, 12])
    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual([
      GAME_PIN,
      LOCK,
      SUBTREE,
      SUBTREE,
      GAME_LOCK,
      'game_comment.all',
      'user_message.deleteAndCount',
      'user_message.deleteAndCount',
      'game_comment.deleteAndCount',
      'moderation_task.deleteAndCount',
      'moderation_appeal.deleteAndCount',
      'game_report.deleteAndCount'
    ])
  })

  it('只删根 (回复随外键级联), 通知、任务、申诉按整棵子树清', async () => {
    seed([row(11)], [row(11), row(12), row(13)])

    await remove([11])

    expect(rec.argsOf('game_comment.deleteAndCount')).toEqual([
      { where: { id: { in: [11] } } }
    ])
    expect(rec.argsOf('game_comment.all')).toEqual([
      expect.objectContaining({ where: { id: { in: [11, 12, 13] } } })
    ])
    expect(rec.argsOf('moderation_task.deleteAndCount')).toEqual([
      {
        where: {
          content_type: 'comment',
          content_id: { in: [11, 12, 13] },
          status: { in: ['pending', 'manual'] }
        }
      }
    ])
    expect(rec.argsOf('moderation_appeal.deleteAndCount')).toEqual([
      {
        where: {
          content_type: 'comment',
          content_id: { in: [11, 12, 13] },
          status: 'pending'
        }
      }
    ])
    // 孤儿举报: 目标已被级联置空且仍未处理
    expect(rec.argsOf('game_report.deleteAndCount')).toEqual([
      { where: { target_type: 'comment', status: 0, comment_id: null } }
    ])
  })

  it('批量删除按 id 升序锁根行, 一次清理覆盖全部子树', async () => {
    seed([row(11), row(21, 0, { game_id: 20 })])

    const { deletedIds } = await remove([21, 11])

    expect(rec.argsOf(LOCK)).toEqual([
      lockingRead(
        LOCK,
        { id: { in: [21, 11] } },
        {
          id: true,
          user_id: true,
          game_id: true,
          resource_id: true,
          status: true
        }
      )
    ])
    expect(rec.argsOf(SUBTREE)).toEqual([[[11, 21]]])
    expect(deletedIds).toEqual([11, 21])
    expect(rec.argsOf('game_comment.deleteAndCount')).toEqual([
      { where: { id: { in: [11, 21] } } }
    ])
  })

  // 没锁住的回复下面还能插进新回复, 随后被级联带走, 它的任务与通知却不在清理集合里
  it('子树收集到稳定为止: 等锁期间才提交的新回复, 下一轮收集并锁住', async () => {
    const rounds = [
      [row(11), row(12)],
      [row(11), row(12), row(13)],
      [row(11), row(12), row(13)]
    ]
    seed([row(11)], [row(11), row(12), row(13)])
    rec.onRaw(/^WITH RECURSIVE subtree/, () => rounds.shift())

    const { deletedIds } = await remove([11])

    expect(rec.argsOf(SUBTREE)).toEqual([[[11]], [[11]], [[11]]])
    expect(deletedIds).toEqual([11, 12, 13])
    expect(rec.argsOf('moderation_task.deleteAndCount')).toEqual([
      {
        where: {
          content_type: 'comment',
          content_id: { in: [11, 12, 13] },
          status: { in: ['pending', 'manual'] }
        }
      }
    ])
  })

  it('没有回复的根只收集一遍: 返回的行都已在根的锁里', async () => {
    seed([row(11)])

    await remove([11])

    expect(rec.argsOf(SUBTREE)).toEqual([[[11]]])
  })

  // 计数触发器只在公开的游戏级评论被删时改 game 行; 评论行全部锁完之后再锁 game 行
  it('game 行只锁公开的游戏级评论所属的游戏, 排在全部评论行之后、第一条清理语句之前', async () => {
    seed(
      [row(11, 0, { game_id: 30 })],
      [
        row(11, 0, { game_id: 30 }),
        row(12, 0, { game_id: 30 }),
        row(13, 2, { game_id: 20 }),
        row(14, 0, { game_id: 10, resource_id: 5 })
      ]
    )

    await remove([11])

    expect(rec.argsOf(GAME_LOCK)).toEqual([
      lockingRead(GAME_LOCK, { id: { in: [30] } })
    ])
    const labels = rec.labels()
    expect(labels.indexOf(GAME_LOCK)).toBeGreaterThan(
      labels.lastIndexOf(SUBTREE)
    )
    expect(labels.indexOf(GAME_LOCK)).toBeLessThan(
      labels.indexOf('game_comment.all')
    )
  })

  // 根是隐藏的 (申诉驳回只删隐藏态), 它下面的公开回复被级联删除时照样触发计数触发器
  it('game 行按整棵子树判定, 不只看根: 隐藏的根带着公开回复时也要锁', async () => {
    seed([row(11, 2)], [row(11, 2), row(12, 0)])

    await remove([11], { statusIn: [2] })

    expect(rec.argsOf(GAME_LOCK)).toEqual([
      lockingRead(GAME_LOCK, { id: { in: [10] } })
    ])
  })

  it('被删的行里没有公开的游戏级评论时不锁 game 行', async () => {
    seed([row(11, 2), row(12, 0, { resource_id: 5 })])

    await remove([11, 12])

    expect(rec.labels()).not.toContain(GAME_LOCK)
  })

  // 举报处理要先把本次收集到的举报转为历史, 再由它自己清剩下的孤儿
  it("orphanReports 为 'caller' 时不清孤儿举报", async () => {
    seed([row(11)])

    await remove([11], undefined, 'caller')

    expect(rec.labels()).not.toContain('game_report.deleteAndCount')
    expect(rec.labels().at(-1)).toBe('moderation_appeal.deleteAndCount')
  })
})

describe('守卫在行锁下判定', () => {
  it.each([
    ['隐藏', 2],
    ['待审', 1]
  ])(
    '状态不在 statusIn 里 (%s) 时跳过: 不收集子树、不清理、不删除',
    async (_label, status) => {
      seed([row(11, status)])

      const { plan, deletedIds } = await remove([11], { statusIn: [0] })

      expect(plan.roots).toEqual([])
      expect(plan.skipped).toEqual([{ id: 11, reason: 'status', status }])
      expect(deletedIds).toEqual([])
      // 内容保留时, 它的通知、审核任务、申诉、举报都要留着
      expect(rec.labels()).toEqual([GAME_PIN, LOCK])
      expect(commentPageMock).not.toHaveBeenCalled()
    }
  )

  it('行已不存在时报 gone', async () => {
    seed([])

    const { plan } = await remove([11], { statusIn: [0] })

    expect(plan.skipped).toEqual([{ id: 11, reason: 'gone' }])
    expect(rec.labels()).toEqual([GAME_PIN, LOCK])
  })

  it('ownerUid 不是作者时报 owner', async () => {
    seed([row(11)])

    const { plan } = await remove([11], { statusIn: [0], ownerUid: 8 })

    expect(plan.skipped).toEqual([{ id: 11, reason: 'owner' }])
    expect(rec.labels()).toEqual([GAME_PIN, LOCK])
  })

  it('作者本人、状态符合时放行', async () => {
    seed([row(11)])

    const { plan } = await remove([11], { statusIn: [0], ownerUid: 7 })

    expect(plan.skipped).toEqual([])
    expect(plan.roots.map((item) => item.id)).toEqual([11])
  })

  // 后台删除不设守卫: 隐藏、待审的评论都能删
  it('不传守卫时任何状态都删', async () => {
    seed([row(11, 2), row(12, 1)])

    const { plan, deletedIds } = await remove([11, 12])

    expect(plan.skipped).toEqual([])
    expect(deletedIds).toEqual([11, 12])
  })

  it('一批里通过与跳过并存时只删通过的', async () => {
    seed([row(11), row(12, 2)], [row(11)])

    const { plan, deletedIds } = await remove([11, 12, 13], {
      statusIn: [0]
    })

    expect(plan.skipped).toEqual([
      { id: 12, reason: 'status', status: 2 },
      { id: 13, reason: 'gone' }
    ])
    expect(deletedIds).toEqual([11])
    expect(rec.argsOf(SUBTREE)).toEqual([[[11]]])
  })
})

describe('提交后的缓存失效由被删行的状态推导', () => {
  it('删除公开评论: 评论分页缓存与游戏详情缓存都失效', async () => {
    seed([row(11)])

    await remove([11])

    expect(commentPageMock.mock.calls).toEqual([[10]])
    expect(gameContentMock.mock.calls).toEqual([[[10]]])
  })

  it('资源评论不计入游戏的评论数, 只失效分页缓存', async () => {
    seed([row(11, 0, { resource_id: 5 })])

    await remove([11])

    expect(commentPageMock.mock.calls).toEqual([[10]])
    expect(gameContentMock).not.toHaveBeenCalled()
  })

  // 回复行与根一样在行锁下读到, 状态就是删除瞬间的状态
  it('隐藏的根带着公开回复: 两份缓存都失效', async () => {
    seed([row(11, 2)], [row(11, 2), row(12, 0)])

    await remove([11], { statusIn: [2] })

    expect(commentPageMock.mock.calls).toEqual([[10]])
    expect(gameContentMock.mock.calls).toEqual([[[10]]])
  })

  it('隐藏的根带着待审回复: 不失效任何缓存', async () => {
    seed([row(11, 2)], [row(11, 2), row(12, 1)])

    await remove([11], { statusIn: [2] })

    expect(commentPageMock).not.toHaveBeenCalled()
    expect(gameContentMock).not.toHaveBeenCalled()
  })

  it('没有回复的隐藏或待审评论被删: 不失效任何缓存', async () => {
    seed([row(11, 2), row(12, 1)])

    await remove([11, 12])

    expect(commentPageMock).not.toHaveBeenCalled()
    expect(gameContentMock).not.toHaveBeenCalled()
  })

  it('事务回滚时不失效缓存', async () => {
    seed([row(11)])

    const result = await kunTx('probe', async (ctx) => {
      const plan = await planCommentRemoval(ctx, [11])
      await executeCommentRemoval(ctx, plan, { orphanReports: 'inline' })
      return ctx.fail('后续步骤失败')
    })

    expect(result).toBe('后续步骤失败')
    expect(rec.attempts[0].rolledBack).toBe(true)
    expect(commentPageMock).not.toHaveBeenCalled()
  })
})
