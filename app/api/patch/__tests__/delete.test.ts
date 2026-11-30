import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  findPatchMock,
  findResourcesMock,
  transactionMock,
  txQueryRawMock,
  txExecuteRawMock,
  findCommentsMock,
  findRatingsMock,
  resourceDeleteMock,
  patchDeleteMock,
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
  findPatchMock: vi.fn(),
  findResourcesMock: vi.fn(),
  transactionMock: vi.fn(),
  txQueryRawMock: vi.fn(),
  txExecuteRawMock: vi.fn(),
  findCommentsMock: vi.fn(),
  findRatingsMock: vi.fn(),
  resourceDeleteMock: vi.fn(),
  patchDeleteMock: vi.fn(),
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
  patch_comment: { findMany: findCommentsMock },
  patch_rating: { findMany: findRatingsMock },
  // findMany 挂在事务客户端上: links 与清理 id 集在行锁下重读, 不再用事务外快照
  patch_resource: { delete: resourceDeleteMock, findMany: findResourcesMock },
  patch: { delete: patchDeleteMock },
  admin_log: { create: createLogMock },
  $queryRaw: txQueryRawMock,
  $executeRaw: txExecuteRawMock
}

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch: { findUnique: findPatchMock },
    $transaction: transactionMock
  }
}))

vi.mock('~/app/api/patch/resource/_helper', () => ({
  enqueueResourceLinkDeletions: enqueueDeletionsMock
}))

vi.mock('~/server/storage/s3Outbox', () => ({
  kickS3DeletionDrain: kickDrainMock,
  enqueueS3Deletion: enqueueS3DeletionMock
}))

vi.mock('~/app/api/resource/cache', () => ({
  invalidateResourceListCache: invalidateCacheMock
}))

vi.mock('~/app/api/patch/cache', () => ({
  invalidatePatchContentCache: invalidateContentMock
}))

vi.mock('~/app/api/utils/pendingResourceCache', () => ({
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

import { kunLog } from '~/lib/log.server'
import { deletePatchById } from '~/app/api/patch/delete'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

const admin = kunTestActor({ uid: 99, role: 4, name: 'root' })

const BED = 'https://img.example.test'
const UUID = '0f8c8a8e-3a3b-4c5d-9e6f-1a2b3c4d5e6f'

const resource = (id: number, status: number, section: string) => ({
  id,
  patch_id: 7,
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
  txQueryRawMock.mockResolvedValue([])
  txExecuteRawMock.mockResolvedValue(1)
  findPatchMock.mockResolvedValue({ id: 7, unique_id: 'abcd1234' })
  findResourcesMock.mockResolvedValue([
    resource(1, 0, 'patch'),
    resource(2, 1, 'game')
  ])
  findCommentsMock.mockResolvedValue([{ id: 11 }])
  findRatingsMock.mockResolvedValue([{ id: 21 }])
  vi.stubEnv('KUN_VISUAL_NOVEL_IMAGE_BED_URL', BED)
  patchDeleteMock.mockResolvedValue({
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

describe('deletePatchById', () => {
  it('relies on patch cascade instead of per-resource deletes while keeping cleanup inputs', async () => {
    await expect(deletePatchById({ patchId: 7 }, admin)).resolves.toEqual({})

    expect(resourceDeleteMock).not.toHaveBeenCalled()
    expect(patchDeleteMock).toHaveBeenCalledTimes(1)
    expect(patchDeleteMock).toHaveBeenCalledWith({ where: { id: 7 } })

    expect(deleteTasksMock).toHaveBeenCalledWith(
      'resource',
      [1, 2],
      transactionClient
    )
    expect(deleteAppealsMock).toHaveBeenCalledWith(
      'resource',
      [1, 2],
      transactionClient
    )

    // S3 删除意图在事务内入队 (与行删除原子提交)，而非提交后 Promise.all 直删
    expect(enqueueDeletionsMock).toHaveBeenCalledTimes(1)
    expect(enqueueDeletionsMock).toHaveBeenCalledWith(transactionClient, [
      { s3Key: 'key-1' },
      { s3Key: 'key-2' }
    ])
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

    await expect(deletePatchById({ patchId: 7 }, admin)).resolves.toEqual({})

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
    expect(patchDeleteMock.mock.invocationCallOrder[0]).toBeLessThan(
      createLogMock.mock.invocationCallOrder[0]
    )
  })

  it('throws and skips the after-commit work when the audit row cannot be written', async () => {
    createLogMock.mockRejectedValue(new Error('insert failed'))

    await expect(deletePatchById({ patchId: 7 }, admin)).rejects.toThrow(
      'insert failed'
    )
    expect(queueSearchRemoveMock).not.toHaveBeenCalled()
    expect(kickDrainMock).not.toHaveBeenCalled()
    expect(invalidateContentMock).not.toHaveBeenCalled()
  })

  // 资源行在前、patch 行在后 (LOCK_PROTOCOL 规则 C、P); 级联会带走的内容在 patch 行锁下才收集,
  // 之前收集的话其间提交的内容不在清理集合里 (真库用例在 server/db/__tests__/lockOrder.db.test.ts)
  it('locks the resource rows, then the patch row, and only then collects what the cascade takes', async () => {
    await expect(deletePatchById({ patchId: 7 }, admin)).resolves.toEqual({})

    const sqlOf = (mock: typeof txQueryRawMock) =>
      (mock.mock.calls[0][0] as string[]).join('?').replace(/\s+/g, ' ').trim()
    const orderOf = (mock: typeof txQueryRawMock) =>
      mock.mock.invocationCallOrder[0]
    expect(txQueryRawMock).toHaveBeenCalledTimes(1)
    expect(sqlOf(txQueryRawMock)).toBe(
      'SELECT id FROM patch_resource WHERE patch_id = ? ORDER BY id FOR UPDATE'
    )
    expect(txExecuteRawMock).toHaveBeenCalledTimes(1)
    expect(sqlOf(txExecuteRawMock)).toBe(
      'SELECT id FROM patch WHERE id = ? FOR UPDATE'
    )
    expect(orderOf(txQueryRawMock)).toBeLessThan(orderOf(txExecuteRawMock))
    for (const read of [findResourcesMock, findCommentsMock, findRatingsMock]) {
      expect(orderOf(txExecuteRawMock)).toBeLessThan(orderOf(read))
      expect(orderOf(read)).toBeLessThan(orderOf(patchDeleteMock))
    }
  })

  // 封面没有链接行, 只能按 delete 返回的指针推出那个版本的对象 (X06-01)
  it('enqueues the banner version named by the pointer that delete() returned, without delay', async () => {
    await expect(deletePatchById({ patchId: 7 }, admin)).resolves.toEqual({})

    expect(enqueueS3DeletionMock).toHaveBeenCalledTimes(1)
    expect(enqueueS3DeletionMock).toHaveBeenCalledWith(
      transactionClient,
      [
        `patch/7/banner/${UUID}/banner.avif`,
        `patch/7/banner/${UUID}/banner-mini.avif`,
        `patch/7/banner/${UUID}/banner-full.avif`
      ],
      {}
    )
  })

  it('does not enqueue anything for a pointer outside the configured image bed', async () => {
    patchDeleteMock.mockResolvedValue({
      id: 7,
      banner: 'https://elsewhere.example.test/patch/7/banner/banner.avif'
    })

    await expect(deletePatchById({ patchId: 7 }, admin)).resolves.toEqual({})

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
          patchId: 7,
          pointer: 'https://elsewhere.example.test/patch/7/banner/banner.avif'
        }
      ]
    ])
  })

  it('still resolves when patch content cache invalidation fails', async () => {
    invalidateContentMock.mockRejectedValue(new Error('redis down'))

    await expect(deletePatchById({ patchId: 7 }, admin)).resolves.toEqual({})
  })

  it('skips resource list cache invalidation when no visible patch resource exists', async () => {
    findResourcesMock.mockResolvedValue([
      resource(1, 1, 'patch'),
      resource(2, 0, 'game')
    ])

    await expect(deletePatchById({ patchId: 7 }, admin)).resolves.toEqual({})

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

    await expect(deletePatchById({ patchId: 7 }, admin)).resolves.toEqual({})

    expect(invalidatePendingMock.mock.calls).toEqual([[102], [103]])
  })

  // 被数据库判死锁回滚时重放 (LOCK_PROTOCOL 里仍开着的 R6, 与删游戏自己写明的残留)。第一轮
  // 把回调跑完才在提交时被回滚: 它登记过的提交后动作不能带到第二轮之后再做一遍
  it('replays the transaction when the database rolls it back as a deadlock victim', async () => {
    transactionMock.mockImplementationOnce(
      async (callback: (tx: typeof transactionClient) => Promise<unknown>) => {
        await callback(transactionClient)
        throw Object.assign(new Error('deadlock detected'), { code: 'P2034' })
      }
    )

    await expect(deletePatchById({ patchId: 7 }, admin)).resolves.toEqual({})

    expect(transactionMock).toHaveBeenCalledTimes(2)
    // 两轮都走到了删除
    expect(patchDeleteMock).toHaveBeenCalledTimes(2)
    // 提交后的动作只做一次
    expect(queueSearchRemoveMock).toHaveBeenCalledTimes(1)
    expect(kickDrainMock).toHaveBeenCalledTimes(1)
    expect(invalidateContentMock).toHaveBeenCalledTimes(1)
    expect(invalidateCacheMock).toHaveBeenCalledTimes(1)
  })

  it('gives up after two replays and lets the conflict surface', async () => {
    const conflict = Object.assign(new Error('deadlock detected'), {
      code: 'P2034'
    })
    transactionMock.mockRejectedValue(conflict)

    await expect(deletePatchById({ patchId: 7 }, admin)).rejects.toBe(conflict)

    expect(transactionMock).toHaveBeenCalledTimes(3)
    expect(queueSearchRemoveMock).not.toHaveBeenCalled()
    expect(kickDrainMock).not.toHaveBeenCalled()
  })

  it('returns an error message when the patch does not exist', async () => {
    findPatchMock.mockResolvedValue(null)

    await expect(deletePatchById({ patchId: 7 }, admin)).resolves.toBe(
      '未找到该游戏'
    )
    expect(transactionMock).not.toHaveBeenCalled()
    expect(invalidateContentMock).not.toHaveBeenCalled()
  })
})
