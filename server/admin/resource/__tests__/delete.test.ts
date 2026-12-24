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
// 删除命令与它用到的积木照常执行, 只挡掉它们顶层引入的外部服务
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

import { deadlockDetected } from '~/prisma/__tests__/support/dbErrors'
import { deleteResource } from '~/server/admin/resource/delete'
import { lockingRead } from '~/server/db/__tests__/recordingTransaction'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'
import {
  resourceLink,
  resourceRow,
  s3EnqueuedKeys,
  seedResourceRemoval,
  shortResourceLabels
} from '~/server/content/resource/__tests__/removalFixture'

// 默认的三条: 1 公开 patch (作者 5)、2 待初审 galgame (作者 6)、3 隐藏 patch (作者 7, 在游戏 20)
const defaultRows = () => [
  resourceRow(1, { user_id: 5 }),
  resourceRow(2, {
    user_id: 6,
    status: 2,
    section: 'galgame',
    links: [resourceLink(21, 's3')]
  }),
  resourceRow(3, { user_id: 7, game_id: 20, status: 1, links: [] })
]

// 操作者取自会话 (kunRoute 的 actor), 服务不再为拼文案重查 user
const admin = kunTestActor({ uid: 99, role: 4, name: 'admin' })

// 后台路由收回发布奖励; 删号的清除器传 false
const REFUND = { refundPublishReward: true }

const logContent = () =>
  (rec.argsOf('admin_log.create')[0] as { data: { content: string } }).data
    .content

beforeEach(() => {
  rec.reset()
  vi.resetAllMocks()
  seedResourceRemoval(rec, defaultRows(), [1])
})

describe('deleteResource 批量删除', () => {
  it('一条升序 FOR UPDATE 锁全部行, 单次 deleteAndCount, 派生清理整批一次', async () => {
    await expect(
      deleteResource({ resourceIds: [3, 1, 2] }, admin, REFUND)
    ).resolves.toEqual({ count: 3 })

    expect(rec.attempts).toHaveLength(1)
    const lock = rec.labels()[0]
    expect(lock).toBe('game_resource.all FOR UPDATE')
    expect(rec.argsOf(lock)).toEqual([
      lockingRead(lock, { id: { in: [3, 1, 2] } })
    ])
    // 后台删除收回发布奖励, 不预先锁作者行: user 行排在资源行与 game 行之后
    expect(shortResourceLabels(rec)).toEqual([
      'lock resource',
      // 锁下重读的集合 (而非入参) 是删除与派生清理的事实源
      'game_resource.all',
      // 这些资源下的评论行, 排在 game 行之前
      'lock resource comments',
      // 一条语句升序锁住游戏 10、20 的行, 排在第一条写语句之前
      'lock game',
      'game.all',
      // 评论区站内信整批清一次, 在行删除之前 (评论行尚存时)
      'game_comment.all',
      'game_comment.all',
      'user_message.deleteAndCount',
      'user_message.deleteAndCount',
      'game_resource.deleteAndCount',
      // 评论的与资源自己的审核任务、申诉都在删除之后
      'moderation_task.deleteAndCount',
      'moderation_task.deleteAndCount',
      'moderation_appeal.deleteAndCount',
      'moderation_appeal.deleteAndCount',
      'game_report.deleteAndCount',
      // 删除之后按作者升序各收回 3 点
      'user.updateFirst',
      'user.updateFirst',
      'user.updateFirst',
      // 全部余额语句之后一次写入流水, 一个作者一行
      'point_ledger.createAndCount',
      // 游戏 10、20 各重算一次: 先锁 game 行 (已预锁, 重入) 再读
      'lock game',
      'game_resource.all',
      'game.updateFirst',
      'lock game',
      'game_resource.all',
      'game.updateFirst',
      'search_outbox.enqueue',
      's3_deletion_outbox.enqueue',
      'admin_log.create'
    ])
    expect(rec.argsOf('game_resource.deleteAndCount')).toEqual([
      { where: { id: { in: [1, 2, 3] } } }
    ])
    expect(rec.argsOf('user.updateFirst')).toEqual(
      [5, 6, 7].map((id) => ({
        where: { id },
        data: { moemoepoint: { increment: -3 } }
      }))
    )
    expect(rec.argsOf('point_ledger.createAndCount')).toEqual([
      {
        data: [5, 6, 7].map((user_id) => ({
          user_id,
          delta: -3,
          reason: 'resource_publish_revoked'
        }))
      }
    ])
    expect(userSessionMock.mock.calls).toEqual([[5], [6], [7]])
  })

  it('游戏聚合重算与搜索入箱按 gameId 去重升序, S3 仅入队 s3 链接', async () => {
    seedResourceRemoval(rec, [
      resourceRow(1, { game_id: 20, links: [resourceLink(11, 's3')] }),
      resourceRow(2, { game_id: 10, links: [resourceLink(21, 'user')] }),
      resourceRow(3, { game_id: 20, links: [resourceLink(31, 's3')] })
    ])

    await deleteResource({ resourceIds: [1, 2, 3] }, admin, REFUND)

    expect(
      rec
        .argsOf('game.updateFirst')
        .map((args) => (args as { where: { id: number } }).where.id)
    ).toEqual([10, 20])
    const enqueue = rec
      .labels()
      .find((label) => label.includes('INSERT INTO search_outbox')) as string
    expect(rec.argsOf(enqueue)).toEqual([[[10, 20]]])
    // 入队在事务内 (审计日志之前), 与行删除原子提交
    expect(s3EnqueuedKeys(rec)).toEqual([['k-11', 'k-31']])
  })

  it('提交后失效沿用单删闸门: 仅 status=0 的 game 失效详情, section=patch 才失效列表, 2/3 失效作者 pending', async () => {
    await deleteResource({ resourceIds: [1, 2, 3] }, admin, REFUND)

    expect(gameContentMock.mock.calls).toEqual([['game-10'], ['game-20']])
    // 资源 3 (游戏 20) 删除时 status=1, 不在详情集合里
    expect(resourceDetailMock.mock.calls).toEqual([[10]])
    expect(resourceListMock).toHaveBeenCalledTimes(1)
    // 仅资源 2 (status=2, 作者 6) 触发 pending 失效
    expect(pendingResourceMock.mock.calls).toEqual([[6]])
    expect(kickSearchMock).toHaveBeenCalledTimes(1)
    expect(kickS3Mock).toHaveBeenCalledTimes(1)
  })

  it('被删行均非 status=0 时不失效详情与列表', async () => {
    seedResourceRemoval(rec, [
      resourceRow(1, { user_id: 5, status: 1 }),
      resourceRow(2, { user_id: 6, status: 3 })
    ])

    await expect(
      deleteResource({ resourceIds: [1, 2] }, admin, REFUND)
    ).resolves.toEqual({
      count: 2
    })

    expect(resourceDetailMock).not.toHaveBeenCalled()
    expect(resourceListMock).not.toHaveBeenCalled()
    expect(pendingResourceMock.mock.calls).toEqual([[6]])
  })

  it('删号的清除器不收回: 不扣分、不失效作者会话', async () => {
    await expect(
      deleteResource({ resourceIds: [1, 2, 3] }, admin, {
        refundPublishReward: false
      })
    ).resolves.toEqual({ count: 3 })

    expect(rec.labels()).not.toContain('user.updateFirst')
    expect(rec.labels()).not.toContain('point_ledger.createAndCount')
    expect(userSessionMock).not.toHaveBeenCalled()
  })

  it('锁到 0 行返回业务错误且无任何写入', async () => {
    seedResourceRemoval(rec, [])

    await expect(
      deleteResource({ resourceIds: [1, 2, 3] }, admin, REFUND)
    ).resolves.toBe('未找到对应的资源')

    expect(shortResourceLabels(rec)).toEqual(['lock resource'])
    expect(gameContentMock).not.toHaveBeenCalled()
    expect(kickSearchMock).not.toHaveBeenCalled()
    expect(kickS3Mock).not.toHaveBeenCalled()
  })

  it('单条删除保持原有全量快照审计格式, 敏感链接字段已脱敏', async () => {
    seedResourceRemoval(rec, [
      resourceRow(1, { links: [resourceLink(11, 's3')] })
    ])

    await expect(
      deleteResource({ resourceIds: [1] }, admin, REFUND)
    ).resolves.toEqual({
      count: 1
    })

    const content = logContent()
    expect(rec.argsOf('admin_log.create')).toEqual([
      { data: { type: 'delete', user_id: 99, actor_name: 'admin', content } }
    ])
    expect(content).toContain('管理员 admin 删除了一个资源')
    expect(content).toContain('Galgame 名:\nname-10')
    expect(content).toContain('资源信息:')
    expect(content).toContain('"name":"resource-1"')
    expect(content).not.toContain('c-11')
    expect(content).not.toContain('k-11')
    expect(content).not.toContain('"password"')
  })

  it('批量审计日志记录全部 id 与前 10 条摘要', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => i + 1)
    seedResourceRemoval(
      rec,
      ids.map((id) => resourceRow(id, { links: [resourceLink(id * 10, 's3')] }))
    )

    await deleteResource({ resourceIds: ids }, admin, REFUND)

    const content = logContent()
    expect(content).toContain('管理员 admin 批量删除了 12 条资源')
    expect(content).toContain(`资源 ID: ${ids.join(', ')}`)
    expect(content).toContain('其余 2 条资源摘要已省略')
    expect(content).toContain('"gameName":"name-10"')
    expect(content).toContain('"linkCount":1')
    expect(content).not.toContain('"content"')
  })

  it('事务超时上调至 60s, 整批共用一个事务', async () => {
    await deleteResource({ resourceIds: [1, 2, 3] }, admin, REFUND)

    expect(rec.attempts).toHaveLength(1)
    expect(rec.attempts[0].options).toEqual({ timeout: 60000 })
  })

  it('40P01 冲突重试整个事务, 提交后的副作用只按最终一次的结果执行', async () => {
    let lockCalls = 0
    rec.on('admin_log.create', () => {
      lockCalls++
      if (lockCalls === 1) {
        throw deadlockDetected()
      }
      return {}
    })

    await expect(
      deleteResource({ resourceIds: [1, 2, 3] }, admin, REFUND)
    ).resolves.toEqual({ count: 3 })

    expect(rec.attempts.map((attempt) => attempt.committed)).toEqual([
      false,
      true
    ])
    expect(gameContentMock.mock.calls).toEqual([['game-10'], ['game-20']])
    expect(kickSearchMock).toHaveBeenCalledTimes(1)
    expect(kickS3Mock).toHaveBeenCalledTimes(1)
  })

  it('非冲突错误不重试直接抛出', async () => {
    rec.on('admin_log.create', () => {
      throw new Error('boom')
    })

    await expect(
      deleteResource({ resourceIds: [1, 2, 3] }, admin, REFUND)
    ).rejects.toThrow('boom')

    expect(rec.attempts).toHaveLength(1)
    expect(kickSearchMock).not.toHaveBeenCalled()
  })

  it('连续 3 次冲突后放弃', async () => {
    rec.on('admin_log.create', () => {
      throw deadlockDetected()
    })

    await expect(
      deleteResource({ resourceIds: [1, 2, 3] }, admin, REFUND)
    ).rejects.toThrow('deadlock detected')

    expect(rec.attempts).toHaveLength(3)
    expect(kickS3Mock).not.toHaveBeenCalled()
  })
})
