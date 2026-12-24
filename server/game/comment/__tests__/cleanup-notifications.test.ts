import { beforeEach, describe, expect, it, vi } from 'vitest'

import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import { cleanupCommentNotifications } from '~/server/game/comment/notifications'

type CommentRow = {
  id: number
  user_id: number
  parent_id: number | null
  resource_id: number | null
  parent: { user_id: number } | null
  resource: { user_id: number } | null
  game: { unique_id: string }
}

const makeRow = (overrides: Partial<CommentRow> = {}): CommentRow => ({
  id: 11,
  user_id: 7,
  parent_id: null,
  resource_id: null,
  parent: null,
  resource: null,
  game: { unique_id: 'game-10' },
  ...overrides
})

const makeTx = (rows: CommentRow[]) => ({
  game_comment: { all: vi.fn().mockResolvedValue(rows) },
  user_message: { deleteAndCount: vi.fn().mockResolvedValue(0) }
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('cleanupCommentNotifications', () => {
  it('顶层普通评论也清理点赞与提及: like 锚 recipient=作者, mention 锚 sender=作者', async () => {
    const tx = makeTx([makeRow()])

    await cleanupCommentNotifications(kunTxDouble(tx), [11])

    expect(tx.user_message.deleteAndCount).toHaveBeenCalledTimes(2)
    expect(tx.user_message.deleteAndCount).toHaveBeenNthCalledWith(1, {
      where: {
        type: { in: ['comment', 'like'] },
        recipient_id: { in: [7] },
        link: { in: ['/game-10?tab=comments&commentId=11'] }
      }
    })
    expect(tx.user_message.deleteAndCount).toHaveBeenNthCalledWith(2, {
      where: {
        type: 'mention',
        sender_id: { in: [7] },
        link: { in: ['/game-10?tab=comments&commentId=11'] }
      }
    })
  })

  it('资源评论子树: recipient 含各行作者+上传者+父作者, sender 含各行作者', async () => {
    const tx = makeTx([
      makeRow({ resource_id: 5, resource: { user_id: 3 } }),
      makeRow({
        id: 12,
        user_id: 9,
        parent_id: 11,
        parent: { user_id: 7 },
        resource_id: 5,
        resource: { user_id: 3 }
      })
    ])

    await cleanupCommentNotifications(kunTxDouble(tx), [11, 12])

    const links = [
      '/game-10/resource/5?commentId=11',
      '/game-10/resource/5?commentId=12'
    ]
    expect(tx.game_comment.all).toHaveBeenCalledTimes(1)
    expect(tx.game_comment.all).toHaveBeenCalledWith({
      where: { id: { in: [11, 12] } },
      select: {
        id: true,
        user_id: true,
        parent_id: true,
        resource_id: true,
        parent: { select: { user_id: true } },
        resource: { select: { user_id: true } },
        game: { select: { unique_id: true } }
      }
    })
    expect(tx.user_message.deleteAndCount).toHaveBeenNthCalledWith(1, {
      where: {
        type: { in: ['comment', 'like'] },
        recipient_id: { in: [7, 3, 9] },
        link: { in: links }
      }
    })
    expect(tx.user_message.deleteAndCount).toHaveBeenNthCalledWith(2, {
      where: {
        type: 'mention',
        sender_id: { in: [7, 9] },
        link: { in: links }
      }
    })
  })

  it('跨游戏批量: unique_id 与 resource_id 均按行取', async () => {
    const tx = makeTx([
      makeRow(),
      makeRow({
        id: 21,
        user_id: 9,
        resource_id: 42,
        resource: { user_id: 3 },
        game: { unique_id: 'game-20' }
      })
    ])

    await cleanupCommentNotifications(kunTxDouble(tx), [11, 21])

    const links = [
      '/game-10?tab=comments&commentId=11',
      '/game-20/resource/42?commentId=21'
    ]
    expect(tx.user_message.deleteAndCount).toHaveBeenNthCalledWith(1, {
      where: {
        type: { in: ['comment', 'like'] },
        recipient_id: { in: [7, 9, 3] },
        link: { in: links }
      }
    })
    expect(tx.user_message.deleteAndCount).toHaveBeenNthCalledWith(2, {
      where: {
        type: 'mention',
        sender_id: { in: [7, 9] },
        link: { in: links }
      }
    })
  })

  it('查不到评论行 (id 集合为空 / 行已被并发删除) 时不发删除语句', async () => {
    const tx = makeTx([])

    await cleanupCommentNotifications(kunTxDouble(tx), [11])

    expect(tx.game_comment.all).toHaveBeenCalledTimes(1)
    expect(tx.user_message.deleteAndCount).not.toHaveBeenCalled()
  })
})
