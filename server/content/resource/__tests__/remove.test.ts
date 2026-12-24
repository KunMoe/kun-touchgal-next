import { beforeEach, describe, expect, it, vi } from 'vitest'

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)
const {
  gameContentMock,
  resourceDetailMock,
  resourceListMock,
  pendingResourceMock,
  userSessionMock,
  kickSearchMock,
  kickS3Mock
} = vi.hoisted(() => ({
  gameContentMock: vi.fn(),
  resourceDetailMock: vi.fn(),
  resourceListMock: vi.fn(),
  pendingResourceMock: vi.fn(),
  userSessionMock: vi.fn(),
  kickSearchMock: vi.fn(),
  kickS3Mock: vi.fn()
}))

vi.mock('~/prisma/index', () => rec.module)
// 积木模块本身照常执行, 只挡掉它们顶层引入的外部服务
vi.mock('~/lib/s3', () => ({}))
vi.mock('~/lib/redis', () => ({}))
vi.mock('~/lib/meilisearch', () => ({ getMeiliClient: () => null }))
vi.mock('~/server/jobs/lease', () => ({
  withJobLease: vi.fn(async () => ({ ran: false }))
}))
vi.mock('~/server/moderation/config', () => ({ getModerationConfig: vi.fn() }))
vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCache: gameContentMock,
  invalidateGameContentCacheByGameId: vi.fn()
}))
vi.mock('~/server/game/comment/cache', () => ({
  invalidateGameCommentCache: vi.fn()
}))
vi.mock('~/server/game/resource/cache', () => ({
  invalidateGameResourceDetailCache: resourceDetailMock
}))
vi.mock('~/server/resource/cache', () => ({
  invalidateResourceListCache: resourceListMock
}))
vi.mock('~/server/resource/pendingResourceCache', () => ({
  invalidateUserPendingResourceCache: pendingResourceMock
}))
vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: userSessionMock
}))
vi.mock('~/server/content/comment/publish', () => ({
  onCommentPublished: vi.fn()
}))
vi.mock('~/server/search/sync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/server/search/sync')>()),
  kickSearchOutboxDrain: kickSearchMock
}))
vi.mock('~/server/storage/s3Outbox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/server/storage/s3Outbox')>()),
  kickS3DeletionDrain: kickS3Mock
}))

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { lockingRead } from '~/server/db/__tests__/recordingTransaction'
import { kunTx } from '~/server/db/tx'
import { kunLog } from '~/lib/log.server'
import {
  executeResourceRemoval,
  planResourceRemoval
} from '~/server/content/resource/remove'
import type {
  ResourceRemovalGuard,
  ResourceRemovalPlan
} from '~/server/content/resource/remove'
import {
  RESOURCE_COMMENT_AUTHOR,
  resourceRow,
  s3EnqueuedKeys,
  seedResourceRemoval
} from './removalFixture'
import type { ResourceRowFixture } from './removalFixture'

const RESOURCE_LOCK = 'game_resource.all FOR UPDATE'
const COMMENT_LOCK = 'game_comment.all FOR UPDATE'
const GAME_LOCK = 'game.all FOR NO KEY UPDATE'

const row = resourceRow
const seed = (rows: ResourceRowFixture[], commentedIds: number[] = []) =>
  seedResourceRemoval(rec, rows, commentedIds)

const remove = (
  ids: number[],
  options: { guard?: ResourceRemovalGuard; refundPublishReward: boolean } = {
    refundPublishReward: false
  }
) =>
  kunTx('probe', async (ctx) => {
    const plan = await planResourceRemoval(ctx, ids, options)
    const result = await executeResourceRemoval(ctx, plan)
    return { plan, ...result }
  }) as Promise<{ plan: ResourceRemovalPlan; deletedIds: number[] }>

// 出箱的原生语句只看前缀
const shortLabels = () =>
  rec
    .labels()
    .map((label) =>
      label.includes('INSERT INTO search_outbox')
        ? 'search_outbox.enqueue'
        : label.includes('INSERT INTO s3_deletion_outbox')
          ? 's3_deletion_outbox.enqueue'
          : label === GAME_LOCK
            ? 'game.lock'
            : label
    )

beforeEach(() => {
  rec.reset()
  vi.resetAllMocks()
})

describe('资源删除的语句顺序', () => {
  it('锁行 → 锁下重读 → 锁资源下的评论行 → 锁 game 行 → 清评论区站内信 → 删除 → 清评论与资源的任务、申诉 → 清孤儿举报 → 重算 → 两个出箱', async () => {
    seed([row(1)], [1])

    const { deletedIds } = await remove([1])

    expect(deletedIds).toEqual([1])
    expect(rec.attempts[0].committed).toBe(true)
    expect(shortLabels()).toEqual([
      RESOURCE_LOCK,
      'game_resource.all',
      // 资源下的评论随级联删除: 排在 game 行之前锁住 (LOCK_PROTOCOL 规则 C; 真库复现在
      // server/db/__tests__/lockOrder.db.test.ts 的 R9)
      COMMENT_LOCK,
      // 删除公开资源会让计数触发器去改 game 行: 先把它锁住
      'game.lock',
      // cleanupResourceCommentNotifications: 收集评论 id (留给删除之后), 按它们清评论区的站内信
      'game_comment.all',
      'game_comment.all',
      'user_message.deleteAndCount',
      'user_message.deleteAndCount',
      'game_resource.deleteAndCount',
      // 评论行随级联删掉之后, 才清评论的与资源自己的审核任务、申诉 (LOCK_PROTOCOL 规则 S;
      // 真库复现在 server/db/__tests__/lockOrder.db.test.ts 的 R3)
      'moderation_task.deleteAndCount',
      'moderation_task.deleteAndCount',
      'moderation_appeal.deleteAndCount',
      'moderation_appeal.deleteAndCount',
      // 级联删掉的评论上的孤儿举报
      'game_report.deleteAndCount',
      // recalcGameType: game 行 → 读公开资源 → 写游戏聚合
      'game.lock',
      'game_resource.all',
      'game.updateFirst',
      'search_outbox.enqueue',
      's3_deletion_outbox.enqueue'
    ])
    expect(rec.argsOf(COMMENT_LOCK)).toEqual([
      lockingRead(COMMENT_LOCK, { resource_id: { in: [1] } })
    ])
    // 收件人 / 发件人锚点让两条语句走索引: link 无索引, 不能单独当条件
    const link = { in: ['/game-10/resource/1?commentId=100'] }
    expect(rec.argsOf('user_message.deleteAndCount')).toEqual([
      {
        where: {
          type: { in: ['comment', 'like'] },
          recipient_id: { in: [RESOURCE_COMMENT_AUTHOR, 7] },
          link
        }
      },
      {
        where: {
          type: 'mention',
          sender_id: { in: [RESOURCE_COMMENT_AUTHOR] },
          link
        }
      }
    ])
    expect(rec.argsOf('moderation_task.deleteAndCount')).toEqual([
      expect.objectContaining({
        where: expect.objectContaining({
          content_type: 'comment',
          content_id: { in: [100] }
        })
      }),
      expect.objectContaining({
        where: expect.objectContaining({
          content_type: 'resource',
          content_id: { in: [1] }
        })
      })
    ])
    expect(rec.argsOf('game_report.deleteAndCount')).toEqual([
      { where: { target_type: 'comment', status: 0, comment_id: null } }
    ])
  })

  // 事务外的快照与删除之间, 并发编辑会整体重建链接行并换 s3 对象
  it('S3 删除按锁下重读的链接入箱, 只收 s3 存储的', async () => {
    seed([row(1), row(2, { game_id: 20 })])

    await remove([1, 2])

    expect(s3EnqueuedKeys(rec)).toEqual([['k-10', 'k-20']])
    // 外链行没有对象 key: 不把它们交给入队, 否则每次删除都记一条「链接没有 key」的假告警
    expect(kunLog).not.toHaveBeenCalledWith(
      's3.link_without_key',
      expect.anything()
    )
  })

  it('批量删除按 id 升序锁资源行, 游戏按 id 升序重算', async () => {
    seed([
      row(1, { game_id: 30 }),
      row(2, { game_id: 10 }),
      row(3, { game_id: 30 })
    ])

    await remove([3, 1, 2])

    expect(rec.argsOf(RESOURCE_LOCK)).toEqual([
      lockingRead(RESOURCE_LOCK, { id: { in: [3, 1, 2] } })
    ])
    expect(rec.argsOf('game_resource.deleteAndCount')).toEqual([
      { where: { id: { in: [1, 2, 3] } } }
    ])
    expect(
      rec
        .argsOf('game.updateFirst')
        .map((args) => (args as { where: { id: number } }).where.id)
    ).toEqual([10, 30])
  })

  // 计数触发器是行级的: 不预锁的话, game 行的加锁顺序跟着资源行走 (这里是 30 → 10),
  // 另一批资源行不相交、游戏顺序相反的删除会与它互等。升序由语句里的 ORDER BY 保证
  it('第一条清理语句之前, 一条语句锁住全部涉及的 game 行', async () => {
    seed([
      row(1, { game_id: 30 }),
      row(2, { game_id: 10 }),
      row(3, { game_id: 30 })
    ])

    await remove([1, 2, 3])

    expect(rec.argsOf(GAME_LOCK)[0]).toEqual(
      lockingRead(GAME_LOCK, { id: { in: [30, 10] } })
    )
    const labels = rec.labels()
    // 排在资源行、资源下的评论行之后
    expect(labels.indexOf(GAME_LOCK)).toBe(3)
    expect(labels.indexOf(GAME_LOCK)).toBeLessThan(
      labels.indexOf('game_resource.deleteAndCount')
    )
  })
})

describe('收回发布奖励', () => {
  // 作者的 user 行排在内容行与 game 行之后, 与点赞、发布资源同向 (LOCK_PROTOCOL 规则 U)。
  // 先锁 user 行会与两者在真库上互等 (docs/tasks/t30 的实测)
  it('不预先锁作者行: 先锁资源行、评论行与 game 行, 删除之后才扣分', async () => {
    seed([row(1)])

    await remove([1], { refundPublishReward: true })

    const labels = shortLabels()
    expect(labels.slice(0, 4)).toEqual([
      RESOURCE_LOCK,
      'game_resource.all',
      COMMENT_LOCK,
      'game.lock'
    ])
    expect(labels.some((label) => /^user\.\w+ FOR /.test(label))).toBe(false)
    expect(labels.indexOf('game_resource.deleteAndCount')).toBeLessThan(
      labels.indexOf('user.updateFirst')
    )
    expect(rec.argsOf('user.updateFirst')).toEqual([
      { where: { id: 7 }, data: { moemoepoint: { increment: -3 } } }
    ])
    // 流水与扣分在同一个事务里, 排在余额语句之后
    expect(labels.indexOf('user.updateFirst')).toBeLessThan(
      labels.indexOf('point_ledger.createAndCount')
    )
    expect(rec.argsOf('point_ledger.createAndCount')).toEqual([
      { data: [{ user_id: 7, delta: -3, reason: 'resource_publish_revoked' }] }
    ])
    expect(userSessionMock.mock.calls).toEqual([[7]])
  })

  it('同一作者的多个资源合并扣分, 作者按 id 升序', async () => {
    seed([row(1, { user_id: 9 }), row(2), row(3)])

    await remove([1, 2, 3], { refundPublishReward: true })

    expect(rec.argsOf('user.updateFirst')).toEqual([
      { where: { id: 7 }, data: { moemoepoint: { increment: -6 } } },
      { where: { id: 9 }, data: { moemoepoint: { increment: -3 } } }
    ])
    // 全部余额语句之后一次写入, 一个作者一行 (收回几份就是几份的合计), 按 id 升序
    expect(rec.argsOf('point_ledger.createAndCount')).toEqual([
      {
        data: [
          { user_id: 7, delta: -6, reason: 'resource_publish_revoked' },
          { user_id: 9, delta: -3, reason: 'resource_publish_revoked' }
        ]
      }
    ])
  })

  it('不收回时不扣分', async () => {
    seed([row(1)])

    await remove([1], { refundPublishReward: false })

    expect(rec.labels()).not.toContain('user.updateFirst')
    expect(rec.labels()).not.toContain('point_ledger.createAndCount')
    expect(userSessionMock).not.toHaveBeenCalled()
  })

  // 守卫没过时一条写入都没有, 不需要靠回滚把先行的扣分撤回来
  it('守卫未通过时不扣分', async () => {
    seed([row(1, { status: 1 })])

    const { plan } = await remove([1], {
      guard: { statusIn: [0] },
      refundPublishReward: true
    })

    expect(plan.skipped).toEqual([{ id: 1, reason: 'status', status: 1 }])
    expect(rec.labels()).toEqual([RESOURCE_LOCK, 'game_resource.all'])
    expect(userSessionMock).not.toHaveBeenCalled()
  })
})

describe('守卫在行锁下判定', () => {
  it.each([
    ['已上线', 0],
    ['已隐藏', 1],
    ['待审核', 3]
  ])(
    '状态不在 statusIn 里 (%s) 时跳过: 不清理、不删除、不入箱',
    async (_label, status) => {
      seed([row(1, { status })], [1])

      const { plan, deletedIds } = await remove([1], {
        guard: { statusIn: [2] },
        refundPublishReward: false
      })

      expect(plan.rows).toEqual([])
      expect(plan.skipped).toEqual([{ id: 1, reason: 'status', status }])
      expect(deletedIds).toEqual([])
      // 资源保留时, 它评论区的通知、任务、申诉、举报都要留着
      expect(rec.labels()).toEqual([RESOURCE_LOCK, 'game_resource.all'])
      expect(kickS3Mock).not.toHaveBeenCalled()
      expect(kickSearchMock).not.toHaveBeenCalled()
      expect(gameContentMock).not.toHaveBeenCalled()
    }
  )

  it('行已不存在时报 gone, 不再读行', async () => {
    seed([])

    const { plan } = await remove([1], {
      guard: { statusIn: [0] },
      refundPublishReward: false
    })

    expect(plan.skipped).toEqual([{ id: 1, reason: 'gone' }])
    expect(rec.labels()).toEqual([RESOURCE_LOCK])
  })

  it('ownerUid 不是作者时报 owner', async () => {
    seed([row(1)])

    const { plan } = await remove([1], {
      guard: { statusIn: [0], ownerUid: 8 },
      refundPublishReward: false
    })

    expect(plan.skipped).toEqual([{ id: 1, reason: 'owner' }])
  })

  // 没过守卫的资源保留, 它下面的评论不随着锁
  it('一批里只锁通过守卫的资源下面的评论行', async () => {
    seed([row(1), row(2, { status: 1 })])

    const { plan } = await remove([1, 2], {
      guard: { statusIn: [0] },
      refundPublishReward: false
    })

    expect(plan.skipped).toEqual([{ id: 2, reason: 'status', status: 1 }])
    expect(rec.argsOf(COMMENT_LOCK)).toEqual([
      lockingRead(COMMENT_LOCK, { resource_id: { in: [1] } })
    ])
  })

  // 后台删除不设守卫: 隐藏、待审的资源都能删
  it('不传守卫时任何状态都删', async () => {
    seed([row(1, { status: 1 }), row(2, { status: 2 }), row(3, { status: 3 })])

    const { plan, deletedIds } = await remove([1, 2, 3])

    expect(plan.skipped).toEqual([])
    expect(deletedIds).toEqual([1, 2, 3])
  })
})

describe('提交后的副作用', () => {
  it('删除公开的 patch 资源: 游戏聚合、资源详情、资源列表缓存都失效, 两个出箱各踢一次', async () => {
    seed([row(1)])

    await remove([1])

    expect(gameContentMock.mock.calls).toEqual([['game-10']])
    expect(resourceDetailMock.mock.calls).toEqual([[10]])
    expect(resourceListMock).toHaveBeenCalledTimes(1)
    expect(pendingResourceMock).not.toHaveBeenCalled()
    expect(kickSearchMock).toHaveBeenCalledTimes(1)
    expect(kickS3Mock).toHaveBeenCalledTimes(1)
  })

  it('公开的 galgame 资源不在资源列表里, 不失效列表缓存', async () => {
    seed([row(1, { section: 'galgame' })])

    await remove([1])

    expect(resourceDetailMock.mock.calls).toEqual([[10]])
    expect(resourceListMock).not.toHaveBeenCalled()
  })

  // 初审拒绝与申诉驳回的守卫删除: 行不在公开集里
  it.each([
    ['待初审', 2, true],
    ['待审核', 3, true],
    ['已隐藏', 1, false]
  ])(
    '删除%s的资源: 不失效资源详情与列表缓存',
    async (_label, status, pending) => {
      seed([row(1, { status })])

      await remove([1])

      expect(resourceDetailMock).not.toHaveBeenCalled()
      expect(resourceListMock).not.toHaveBeenCalled()
      // 作者的「有待审资源」标记可能翻假
      expect(pendingResourceMock.mock.calls).toEqual(pending ? [[7]] : [])
      // 游戏聚合跟随重算, 照常失效
      expect(gameContentMock.mock.calls).toEqual([['game-10']])
    }
  )

  it('批量删除: 每个游戏的聚合缓存失效一次, 出箱各只踢一次', async () => {
    seed([row(1), row(2, { game_id: 20 }), row(3)])

    await remove([1, 2, 3])

    expect(gameContentMock.mock.calls).toEqual([['game-10'], ['game-20']])
    expect(resourceDetailMock.mock.calls).toEqual([[10], [20]])
    expect(kickSearchMock).toHaveBeenCalledTimes(1)
    expect(kickS3Mock).toHaveBeenCalledTimes(1)
  })

  it('事务回滚时没有任何提交后副作用', async () => {
    seed([row(1)])

    const result = await kunTx('probe', async (ctx) => {
      const plan = await planResourceRemoval(ctx, [1], {
        refundPublishReward: true
      })
      await executeResourceRemoval(ctx, plan)
      return ctx.fail('后续步骤失败')
    })

    expect(result).toBe('后续步骤失败')
    expect(rec.attempts[0].rolledBack).toBe(true)
    expect(gameContentMock).not.toHaveBeenCalled()
    expect(userSessionMock).not.toHaveBeenCalled()
    expect(kickS3Mock).not.toHaveBeenCalled()
    expect(kickSearchMock).not.toHaveBeenCalled()
  })
})
