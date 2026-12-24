import { beforeEach, describe, expect, it, vi } from 'vitest'

const { transactionMock, invalidateGameContentCacheMock } = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  invalidateGameContentCacheMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    transaction: transactionMock
  })
)

vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCache: invalidateGameContentCacheMock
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
import { recalcGameType } from '~/server/game/resource/_helper'

const makeTx = (uniqueId = 'abcd1234') => ({
  game_resource: {
    all: vi
      .fn()
      .mockResolvedValue([
        { type: ['galgame'], language: ['zh-Hans'], platform: ['windows'] }
      ])
  },
  game: {
    forNoKeyUpdate: vi.fn().mockResolvedValue([{ id: 1 }]),
    updateFirst: vi.fn().mockResolvedValue({ unique_id: uniqueId })
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  invalidateGameContentCacheMock.mockResolvedValue(undefined)
})

describe('recalcGameType', () => {
  it('传入事务客户端时: 第一条语句锁 game 行、不取通告锁, 重算聚合并返回 unique_id, 但不在事务内失效缓存 (M-04)', async () => {
    const tx = makeTx('unique01')

    const result = await recalcGameType(1, kunTxDouble(tx))

    expect(result).toBe('unique01')
    // 这份聚合只有 game 行锁一把互斥量 (481001 通告锁已退役), 随调用方事务提交/回滚释放。
    // 它必须排在读之前: 先读后锁的话, 重叠的两个事务各自读到对方提交之前的资源集
    // 替身上没有 query / execute: 去取通告锁就会抛错
    expect(tx.game.forNoKeyUpdate.mock.calls).toEqual([
      [
        {
          where: { id: { in: [1] } },
          select: { id: true },
          orderBy: [{ id: 'asc' }],
          lock: 'FOR NO KEY UPDATE'
        }
      ]
    ])
    expect(tx.game.forNoKeyUpdate.mock.invocationCallOrder[0]).toBeLessThan(
      tx.game_resource.all.mock.invocationCallOrder[0]
    )
    // 事务内写聚合字段
    expect(tx.game.updateFirst).toHaveBeenCalledWith({
      where: { id: 1 },
      data: {
        type: ['galgame'],
        language: ['zh-Hans'],
        platform: ['windows']
      },
      select: { unique_id: true }
    })
    // 核心: 事务提交前绝不失效缓存, 否则并发读会用旧的已提交态回填
    expect(invalidateGameContentCacheMock).not.toHaveBeenCalled()
    // 传 tx 时不自开事务
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('传入事务客户端时: 重算不碰 Redis, 缓存失效即使会抛也不参与事务 (M-04 缺陷2)', async () => {
    const tx = makeTx()
    invalidateGameContentCacheMock.mockRejectedValue(new Error('redis down'))

    // 不抛: 重算只依赖 PostgreSQL, Redis 故障无法回滚调用方事务
    await expect(recalcGameType(2, kunTxDouble(tx))).resolves.toBe('abcd1234')
    expect(invalidateGameContentCacheMock).not.toHaveBeenCalled()
  })

  it('不传事务客户端时: 自开事务并严格在提交后才失效缓存', async () => {
    const tx = makeTx('unique02')
    const events: string[] = []
    transactionMock.mockImplementation(
      async (cb: (t: unknown) => Promise<unknown>) => {
        const r = await cb(tx)
        events.push('tx-commit')
        return r
      }
    )
    invalidateGameContentCacheMock.mockImplementation(async () => {
      events.push('invalidate')
    })

    const result = await recalcGameType(3)

    expect(result).toBe('unique02')
    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(invalidateGameContentCacheMock).toHaveBeenCalledWith('unique02')
    // 失效严格发生在事务提交之后
    expect(events).toEqual(['tx-commit', 'invalidate'])
  })

  it('不传事务客户端时: 提交后失效失败被吞掉, 不影响已提交的重算 (best-effort)', async () => {
    const tx = makeTx('unique03')
    transactionMock.mockImplementation((cb: (t: unknown) => Promise<unknown>) =>
      cb(tx)
    )
    invalidateGameContentCacheMock.mockRejectedValue(new Error('redis down'))

    await expect(recalcGameType(4)).resolves.toBe('unique03')
    expect(invalidateGameContentCacheMock).toHaveBeenCalledWith('unique03')
  })
})
