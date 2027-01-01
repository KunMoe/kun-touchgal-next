import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'

const {
  findGameMock,
  findResourcesMock,
  transactionMock,
  lockResourcesMock,
  lockGameMock,
  findCommentsMock,
  findRatingsMock,
  findScreenshotsMock,
  resourceDeleteMock,
  gameDeleteMock,
  deleteTasksMock,
  deleteAppealsMock,
  enqueueDeletionsMock,
  kickDrainMock,
  invalidateCacheMock,
  invalidateContentMock,
  invalidatePendingMock,
  queueSearchRemoveMock,
  enqueueS3DeletionMock,
  createLogMock
} = vi.hoisted(() => ({
  findGameMock: vi.fn(),
  findResourcesMock: vi.fn(),
  transactionMock: vi.fn(),
  lockResourcesMock: vi.fn(),
  lockGameMock: vi.fn(),
  findCommentsMock: vi.fn(),
  findRatingsMock: vi.fn(),
  findScreenshotsMock: vi.fn(),
  resourceDeleteMock: vi.fn(),
  gameDeleteMock: vi.fn(),
  deleteTasksMock: vi.fn(),
  deleteAppealsMock: vi.fn(),
  enqueueDeletionsMock: vi.fn(),
  kickDrainMock: vi.fn(),
  invalidateCacheMock: vi.fn(),
  invalidateContentMock: vi.fn(),
  invalidatePendingMock: vi.fn(),
  queueSearchRemoveMock: vi.fn(),
  enqueueS3DeletionMock: vi.fn(),
  createLogMock: vi.fn()
}))

const transactionClient = {
  game_comment: { all: findCommentsMock },
  game_rating: { all: findRatingsMock },
  game_screenshot: { all: findScreenshotsMock },
  game_resource: {
    forUpdate: lockResourcesMock,
    // 读资源挂在事务客户端上: links 与清理 id 集在行锁下重读, 不用事务外快照
    all: findResourcesMock,
    deleteFirst: resourceDeleteMock
  },
  game: { forUpdate: lockGameMock, deleteFirst: gameDeleteMock },
  admin_log: { create: createLogMock }
}

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { first: findGameMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/game/resource/_helper', () => ({
  enqueueResourceLinkDeletions: enqueueDeletionsMock
}))

vi.mock('~/server/storage/s3Outbox', () => ({
  kickS3DeletionDrain: kickDrainMock,
  enqueueS3Deletion: enqueueS3DeletionMock
}))

vi.mock('~/server/resource/cache', () => ({
  invalidateResourceListCache: invalidateCacheMock
}))

vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCache: invalidateContentMock
}))

vi.mock('~/server/resource/pendingResourceCache', () => ({
  invalidateUserPendingResourceCache: invalidatePendingMock
}))

vi.mock('~/server/moderation/submit', () => ({
  deletePendingModerationTasks: deleteTasksMock
}))

vi.mock('~/server/moderation/appeal', () => ({
  deletePendingAppeals: deleteAppealsMock
}))

vi.mock('~/server/search/sync', () => ({
  queueSearchRemove: queueSearchRemoveMock,
  enqueueSearchOutbox: vi.fn()
}))

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { deadlockDetected } from '~/prisma/__tests__/support/dbErrors'
import { kunLog } from '~/lib/log.server'
import { deleteGameById } from '~/server/game/delete'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

const admin = kunTestActor({ uid: 99, role: 4, name: 'root' })

const BED = 'https://img.example.test'
const UUID = '0f8c8a8e-3a3b-4c5d-9e6f-1a2b3c4d5e6f'

const resource = (id: number, status: number, section: string) => ({
  id,
  game_id: 7,
  user_id: 100 + id,
  status,
  section,
  links: [
    {
      storage: 's3',
      content: `content-${id}`,
      hash: `hash-${id}`,
      s3_key: `key-${id}`
    },
    {
      storage: 'user',
      content: `user-content-${id}`,
      hash: '',
      s3_key: ''
    }
  ]
})

beforeEach(() => {
  vi.clearAllMocks()
  lockResourcesMock.mockResolvedValue([{ id: 1 }, { id: 2 }])
  lockGameMock.mockResolvedValue([{ id: 7 }])
  findGameMock.mockResolvedValue({ id: 7, unique_id: 'abcd1234' })
  findResourcesMock.mockResolvedValue([
    resource(1, 0, 'patch'),
    resource(2, 1, 'game')
  ])
  findCommentsMock.mockResolvedValue([{ id: 11 }])
  findRatingsMock.mockResolvedValue([{ id: 21 }])
  findScreenshotsMock.mockResolvedValue([])
  vi.stubEnv('KUN_VISUAL_NOVEL_IMAGE_BED_URL', BED)
  gameDeleteMock.mockResolvedValue({
    id: 7,
    name: '测试游戏',
    unique_id: 'abcd1234',
    user_id: 3,
    banner: `${BED}/patch/7/banner/${UUID}/banner.avif`
  })
  createLogMock.mockResolvedValue({})
  deleteTasksMock.mockResolvedValue(undefined)
  deleteAppealsMock.mockResolvedValue(undefined)
  enqueueDeletionsMock.mockResolvedValue(undefined)
  invalidateCacheMock.mockResolvedValue(undefined)
  invalidateContentMock.mockResolvedValue(undefined)
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) =>
      callback(transactionClient)
  )
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('deleteGameById', () => {
  it('relies on game cascade instead of per-resource deletes while keeping cleanup inputs', async () => {
    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toEqual({})

    expect(resourceDeleteMock).not.toHaveBeenCalled()
    expect(gameDeleteMock).toHaveBeenCalledTimes(1)
    expect(gameDeleteMock).toHaveBeenCalledWith({ where: { id: 7 } })

    expect(deleteTasksMock).toHaveBeenCalledWith(
      'resource',
      [1, 2],
      kunTxDouble(transactionClient)
    )
    expect(deleteAppealsMock).toHaveBeenCalledWith(
      'resource',
      [1, 2],
      kunTxDouble(transactionClient)
    )

    // S3 删除意图在事务内入队 (与行删除原子提交)，而非提交后 Promise.all 直删
    expect(enqueueDeletionsMock).toHaveBeenCalledTimes(1)
    expect(enqueueDeletionsMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      [{ s3Key: 'key-1' }, { s3Key: 'key-2' }]
    )
    // 提交后即时消费出箱
    expect(kickDrainMock).toHaveBeenCalledTimes(1)

    expect(invalidateCacheMock).toHaveBeenCalledTimes(1)
    // content/introduction 缓存键按 unique_id 删除后仍可达, 必须提交后失效
    expect(invalidateContentMock).toHaveBeenCalledTimes(1)
    expect(invalidateContentMock).toHaveBeenCalledWith('abcd1234')
    expect(queueSearchRemoveMock).toHaveBeenCalledWith(7)
  })

  // 整条游戏连同其下的内容一起消失: 谁删的、删的是什么只剩审计里的这一行
  it('records who deleted which game, in the same transaction as the delete', async () => {
    // 三个数量各不相同: 写串了位置就对不上
    findCommentsMock.mockResolvedValue([{ id: 11 }, { id: 12 }, { id: 13 }])
    findRatingsMock.mockResolvedValue([{ id: 21 }])

    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toEqual({})

    expect(createLogMock.mock.calls).toEqual([
      [
        {
          data: {
            type: 'delete',
            user_id: 99,
            actor_name: 'root',
            content:
              '管理员 root 删除了 Galgame「测试游戏」(ID: 7, 唯一 ID: abcd1234, 建档用户 ID: 3)\n连带删除资源 2 个、评论 3 条、评价 1 条'
          }
        }
      ]
    ])
    expect(gameDeleteMock.mock.invocationCallOrder[0]).toBeLessThan(
      createLogMock.mock.invocationCallOrder[0]
    )
  })

  it('throws and skips the after-commit work when the audit row cannot be written', async () => {
    createLogMock.mockRejectedValue(new Error('insert failed'))

    await expect(deleteGameById({ gameId: 7 }, admin)).rejects.toThrow(
      'insert failed'
    )
    expect(queueSearchRemoveMock).not.toHaveBeenCalled()
    expect(kickDrainMock).not.toHaveBeenCalled()
    expect(invalidateContentMock).not.toHaveBeenCalled()
  })

  // 资源行在前、game 行在后 (LOCK_PROTOCOL 规则 C、P); 级联会带走的内容在 game 行锁下才收集,
  // 之前收集的话其间提交的内容不在清理集合里 (真库用例在 server/db/__tests__/lockOrder.db.test.ts)
  it('locks the resource rows, then the game row, and only then collects what the cascade takes', async () => {
    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toEqual({})

    const orderOf = (mock: typeof lockGameMock) =>
      mock.mock.invocationCallOrder[0]
    expect(lockResourcesMock.mock.calls).toEqual([
      [
        {
          where: { game_id: 7 },
          select: { id: true },
          orderBy: [{ id: 'asc' }],
          lock: 'FOR UPDATE'
        }
      ]
    ])
    expect(lockGameMock.mock.calls).toEqual([
      [{ where: { id: 7 }, select: { id: true }, lock: 'FOR UPDATE' }]
    ])
    expect(orderOf(lockResourcesMock)).toBeLessThan(orderOf(lockGameMock))
    for (const read of [findResourcesMock, findCommentsMock, findRatingsMock]) {
      expect(orderOf(lockGameMock)).toBeLessThan(orderOf(read))
      expect(orderOf(read)).toBeLessThan(orderOf(gameDeleteMock))
    }
  })

  // 封面没有链接行, 只能按 delete 返回的指针推出那个版本的对象 (X06-01)
  it('enqueues the banner version named by the pointer that delete() returned, without delay', async () => {
    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toEqual({})

    expect(enqueueS3DeletionMock).toHaveBeenCalledTimes(1)
    expect(enqueueS3DeletionMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      [
        `patch/7/banner/${UUID}/banner.avif`,
        `patch/7/banner/${UUID}/banner-mini.avif`,
        `patch/7/banner/${UUID}/banner-card.avif`,
        `patch/7/banner/${UUID}/banner-full.avif`
      ],
      {}
    )
  })

  // 截图行随 game 级联删除, 对象要趁行还在时入队; 从简介搬来的存量地址认不出 key, 不回收
  it('enqueues the screenshot objects read under the game row lock, before the delete', async () => {
    findScreenshotsMock.mockResolvedValue([
      { id: 1, url: `${BED}/patch/7/screenshot/${UUID}/game-image.avif` },
      { id: 2, url: `${BED}/uploads/20250425165854085.avif` }
    ])

    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toEqual({})

    expect(findScreenshotsMock).toHaveBeenCalledWith({
      where: { game_id: 7 },
      select: { id: true, url: true },
      orderBy: [{ id: 'asc' }]
    })
    expect(enqueueS3DeletionMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      [
        `patch/7/screenshot/${UUID}/game-image.avif`,
        `patch/7/screenshot/${UUID}/game-image-mini.avif`
      ]
    )
    const orderOf = (mock: typeof lockGameMock) =>
      mock.mock.invocationCallOrder[0]
    expect(orderOf(lockGameMock)).toBeLessThan(orderOf(findScreenshotsMock))
    expect(orderOf(findScreenshotsMock)).toBeLessThan(orderOf(gameDeleteMock))
  })

  it('does not enqueue anything for a pointer outside the configured image bed', async () => {
    gameDeleteMock.mockResolvedValue({
      id: 7,
      banner: 'https://elsewhere.example.test/patch/7/banner/banner.avif'
    })

    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toEqual({})

    expect(enqueueS3DeletionMock).not.toHaveBeenCalled()
    // 没 mock 的标签 / 会社列表缓存失效连不上 Redis 也会记日志, 只数这一个事件
    expect(
      vi
        .mocked(kunLog)
        .mock.calls.filter(([event]) => event === 'banner.pointer_unrecognized')
    ).toEqual([
      [
        'banner.pointer_unrecognized',
        {
          gameId: 7,
          pointer: 'https://elsewhere.example.test/patch/7/banner/banner.avif'
        }
      ]
    ])
  })

  it('still resolves when game content cache invalidation fails', async () => {
    invalidateContentMock.mockRejectedValue(new Error('redis down'))

    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toEqual({})
  })

  it('skips resource list cache invalidation when no visible game resource exists', async () => {
    findResourcesMock.mockResolvedValue([
      resource(1, 1, 'patch'),
      resource(2, 0, 'game')
    ])

    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toEqual({})

    expect(invalidateCacheMock).not.toHaveBeenCalled()
  })

  // 作者的待审标记 (hasPendingResource) 随待初审 / 待审核资源一起消失
  it('invalidates the pending flag of owners whose awaiting resources are cascaded', async () => {
    findResourcesMock.mockResolvedValue([
      resource(1, 0, 'patch'),
      resource(2, 2, 'patch'),
      resource(3, 3, 'game'),
      resource(4, 1, 'game')
    ])

    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toEqual({})

    expect(invalidatePendingMock.mock.calls).toEqual([[102], [103]])
  })

  // 被数据库判死锁回滚时重放 (LOCK_PROTOCOL 里仍开着的 R6, 与删游戏自己写明的残留)。第一轮
  // 把回调跑完才在提交时被回滚: 它登记过的提交后动作不能带到第二轮之后再做一遍
  it('replays the transaction when the database rolls it back as a deadlock victim', async () => {
    transactionMock.mockImplementationOnce(
      async (callback: (tx: typeof transactionClient) => Promise<unknown>) => {
        await callback(transactionClient)
        throw deadlockDetected()
      }
    )

    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toEqual({})

    expect(transactionMock).toHaveBeenCalledTimes(2)
    // 两轮都走到了删除
    expect(gameDeleteMock).toHaveBeenCalledTimes(2)
    // 提交后的动作只做一次
    expect(queueSearchRemoveMock).toHaveBeenCalledTimes(1)
    expect(kickDrainMock).toHaveBeenCalledTimes(1)
    expect(invalidateContentMock).toHaveBeenCalledTimes(1)
    expect(invalidateCacheMock).toHaveBeenCalledTimes(1)
  })

  it('gives up after two replays and lets the conflict surface', async () => {
    const conflict = deadlockDetected()
    transactionMock.mockRejectedValue(conflict)

    await expect(deleteGameById({ gameId: 7 }, admin)).rejects.toBe(conflict)

    expect(transactionMock).toHaveBeenCalledTimes(3)
    expect(queueSearchRemoveMock).not.toHaveBeenCalled()
    expect(kickDrainMock).not.toHaveBeenCalled()
  })

  it('returns an error message when the game does not exist', async () => {
    findGameMock.mockResolvedValue(null)

    await expect(deleteGameById({ gameId: 7 }, admin)).resolves.toBe(
      '未找到该游戏'
    )
    expect(transactionMock).not.toHaveBeenCalled()
    expect(invalidateContentMock).not.toHaveBeenCalled()
  })
})
