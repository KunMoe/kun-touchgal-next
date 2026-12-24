import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({})
)

vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCache: vi.fn()
}))

vi.mock('~/lib/redis', () => ({
  acquireKvLock: vi.fn(),
  delKv: vi.fn(),
  getKv: vi.fn(),
  releaseKvLock: vi.fn()
}))

vi.mock('~/lib/s3', () => ({
  copyObject: vi.fn(),
  deleteFileFromS3: vi.fn(),
  headObject: vi.fn()
}))

vi.mock('~/server/storage/s3Outbox', () => ({
  enqueueS3Deletion: vi.fn()
}))

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: vi.fn()
}))

import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import { cleanupResourceCommentNotifications } from '~/server/game/resource/_helper'

type CommentRow = {
  id: number
  user_id: number
  parent_id: number | null
  resource_id: number
  parent: { user_id: number } | null
  resource: { user_id: number }
  game: { unique_id: string }
}

const makeRow = (overrides: Partial<CommentRow> = {}): CommentRow => ({
  id: 11,
  user_id: 7,
  parent_id: null,
  resource_id: 5,
  parent: null,
  resource: { user_id: 3 },
  game: { unique_id: 'game-10' },
  ...overrides
})

// 假对象上只有这两张表: 函数若去碰审核任务或申诉 (它们要等评论行随资源删掉之后才清,
// 由调用方做), 这里直接抛错
const makeTx = (rows: CommentRow[]) => ({
  game_comment: {
    all: vi.fn().mockResolvedValue(rows)
  },
  user_message: {
    deleteAndCount: vi.fn().mockResolvedValue(0)
  }
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('cleanupResourceCommentNotifications', () => {
  // user_message.link 无索引: 每条删除都要带收件人或发件人, 不能只凭链接 (含前缀) 去删
  it('资源有评论时按评论 id 清理站内信, 返回评论 id 供删除之后清任务与申诉', async () => {
    const tx = makeTx([
      makeRow(),
      makeRow({ id: 12, user_id: 9, parent_id: 11, parent: { user_id: 7 } })
    ])

    const commentIds = await cleanupResourceCommentNotifications(
      kunTxDouble(tx),
      5
    )

    expect(tx.game_comment.all).toHaveBeenNthCalledWith(1, {
      where: { resource_id: { in: [5] } },
      select: { id: true }
    })
    expect(tx.game_comment.all).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { id: { in: [11, 12] } } })
    )
    const link = {
      in: [
        '/game-10/resource/5?commentId=11',
        '/game-10/resource/5?commentId=12'
      ]
    }
    expect(tx.user_message.deleteAndCount.mock.calls).toEqual([
      [
        {
          where: {
            type: { in: ['comment', 'like'] },
            recipient_id: { in: [7, 3, 9] },
            link
          }
        }
      ],
      [{ where: { type: 'mention', sender_id: { in: [7, 9] }, link } }]
    ])
    expect(commentIds).toEqual([11, 12])
  })

  it('批量: 整批资源的评论合并清理, 语句数不随资源数增长', async () => {
    const tx = makeTx([
      makeRow(),
      makeRow({
        id: 21,
        resource_id: 8,
        resource: { user_id: 4 },
        game: { unique_id: 'game-20' }
      })
    ])

    const commentIds = await cleanupResourceCommentNotifications(
      kunTxDouble(tx),
      [5, 6, 8]
    )

    expect(tx.game_comment.all).toHaveBeenCalledTimes(2)
    expect(tx.game_comment.all).toHaveBeenNthCalledWith(1, {
      where: { resource_id: { in: [5, 6, 8] } },
      select: { id: true }
    })
    expect(tx.user_message.deleteAndCount).toHaveBeenCalledTimes(2)
    for (const [args] of tx.user_message.deleteAndCount.mock.calls) {
      expect(args.where.link).toEqual({
        in: [
          '/game-10/resource/5?commentId=11',
          '/game-20/resource/8?commentId=21'
        ]
      })
    }
    expect(commentIds).toEqual([11, 21])
  })

  it('资源无评论或不存在时不做任何清理, 返回空', async () => {
    const tx = makeTx([])

    await expect(
      cleanupResourceCommentNotifications(kunTxDouble(tx), 5)
    ).resolves.toEqual([])

    expect(tx.game_comment.all).toHaveBeenCalledTimes(1)
    expect(tx.user_message.deleteAndCount).not.toHaveBeenCalled()
  })
})
