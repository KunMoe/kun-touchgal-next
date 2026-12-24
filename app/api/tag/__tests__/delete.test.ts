import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'

const {
  findUniqueMock,
  deleteMock,
  relationFindManyMock,
  tagLockMock,
  affectedUsersMock,
  transactionMock,
  invalidateMock,
  invalidateUserSessionsMock,
  enqueueBatchMock,
  kickDrainMock,
  gameContentMock,
  tx
} = vi.hoisted(() => {
  const deleteMock = vi.fn()
  const relationFindManyMock = vi.fn()
  const tagLockMock = vi.fn()
  const affectedUsersMock = vi.fn()
  return {
    findUniqueMock: vi.fn(),
    deleteMock,
    relationFindManyMock,
    tagLockMock,
    affectedUsersMock,
    transactionMock: vi.fn(),
    invalidateMock: vi.fn(),
    invalidateUserSessionsMock: vi.fn(),
    enqueueBatchMock: vi.fn(),
    kickDrainMock: vi.fn(),
    gameContentMock: vi.fn(),
    tx: {
      game_tag: { forUpdate: tagLockMock, deleteFirst: deleteMock },
      game_tag_relation: { all: relationFindManyMock },
      // 事务里唯一的原生查询: 屏蔽了这个标签的用户
      query: affectedUsersMock
    }
  }
})

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_tag: { first: findUniqueMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/tag/cache', () => ({
  invalidateTagListCache: invalidateMock
}))

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSessions: invalidateUserSessionsMock
}))

vi.mock('~/server/search/sync', () => ({
  enqueueSearchOutboxBatch: enqueueBatchMock,
  kickSearchOutboxDrain: kickDrainMock
}))

// 关联游戏的详情与简介内嵌标签 / 会社名, 改名与删除要失效它们 (D06-01)
vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCacheByGameId: gameContentMock
}))

import { deleteTag } from '~/app/api/tag/delete'

const TAG = { id: 1, name: 'ADV', count: 2, alias: [] }

describe('deleteTag 搜索索引同步与屏蔽会话失效', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    findUniqueMock.mockResolvedValue(TAG)
    deleteMock.mockResolvedValue(TAG)
    relationFindManyMock.mockResolvedValue([{ game_id: 11 }, { game_id: 12 }])
    tagLockMock.mockResolvedValue({ id: TAG.id })
    affectedUsersMock.mockResolvedValue([])
    transactionMock.mockImplementation(async (fn) => fn(tx))
    invalidateMock.mockResolvedValue(undefined)
    invalidateUserSessionsMock.mockResolvedValue(undefined)
    enqueueBatchMock.mockResolvedValue(undefined)
  })

  it('删除前锁定标签并读取关联 game（Cascade 会清关系行），入队后 kick', async () => {
    const events: string[] = []
    tagLockMock.mockImplementation(async () => {
      events.push('tag-lock')
      return { id: TAG.id }
    })
    affectedUsersMock.mockImplementation(async () => {
      events.push('affected-users-read')
      return [{ id: 101 }, { id: 202 }]
    })
    relationFindManyMock.mockImplementation(async () => {
      events.push('relation-read')
      return [{ game_id: 11 }, { game_id: 12 }]
    })
    deleteMock.mockImplementation(async () => {
      events.push('tag-delete')
      return TAG
    })

    await expect(deleteTag(1)).resolves.toEqual({})

    expect(events).toEqual([
      'tag-lock',
      'relation-read',
      'affected-users-read',
      'tag-delete'
    ])
    expect(tagLockMock.mock.calls).toEqual([
      [{ where: { id: 1 }, select: { id: true }, lock: 'FOR UPDATE' }]
    ])
    const [{ sql, values }] = affectedUsersMock.mock.calls[0]
    expect(sql).toContain('cardinality("blocked_tag_ids") > 0')
    expect(sql).toContain('"blocked_tag_ids" && ?')
    expect(values).toEqual([[1]])
    // 入队作用在事务 tx 上，与删除原子提交
    expect(enqueueBatchMock).toHaveBeenCalledWith(kunTxDouble(tx), [11, 12])
    expect(kickDrainMock).toHaveBeenCalledTimes(1)
    expect(invalidateMock).toHaveBeenCalledTimes(1)
    expect(invalidateUserSessionsMock).toHaveBeenCalledWith([101, 202])
    expect(gameContentMock.mock.calls).toEqual([[[11, 12]]])
  })

  it('无关联 game 且无受影响用户时入队空数组、不 kick、不失效用户会话', async () => {
    relationFindManyMock.mockResolvedValue([])

    await expect(deleteTag(1)).resolves.toEqual({})

    expect(enqueueBatchMock).toHaveBeenCalledWith(kunTxDouble(tx), [])
    expect(kickDrainMock).not.toHaveBeenCalled()
    expect(invalidateUserSessionsMock).not.toHaveBeenCalled()
  })

  it('标签不存在时返回错误、不删除、不入队', async () => {
    findUniqueMock.mockResolvedValue(null)

    await expect(deleteTag(1)).resolves.toBe('未找到对应的标签')

    expect(deleteMock).not.toHaveBeenCalled()
    expect(enqueueBatchMock).not.toHaveBeenCalled()
    expect(gameContentMock).not.toHaveBeenCalled()
    expect(invalidateUserSessionsMock).not.toHaveBeenCalled()
  })

  it('锁下发现标签已被并发删除时返回错误且不失效缓存', async () => {
    tagLockMock.mockResolvedValue(null)

    await expect(deleteTag(1)).resolves.toBe('未找到对应的标签')

    expect(deleteMock).not.toHaveBeenCalled()
    expect(enqueueBatchMock).not.toHaveBeenCalled()
    expect(invalidateMock).not.toHaveBeenCalled()
    expect(invalidateUserSessionsMock).not.toHaveBeenCalled()
  })
})
