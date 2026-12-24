import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  folderFindUnique: vi.fn(),
  relationFindMany: vi.fn(),
  txRelationFindMany: vi.fn(),
  folderDelete: vi.fn(),
  transaction: vi.fn(),
  bumpVersion: vi.fn(),
  invalidateStatus: vi.fn(),
  invalidateContent: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user_game_favorite_folder: { first: mocks.folderFindUnique },
    user_game_favorite_folder_relation: { all: mocks.relationFindMany },
    transaction: mocks.transaction
  })
)

vi.mock('~/server/game/cache', () => ({
  bumpGameFavoriteCacheVersion: mocks.bumpVersion,
  invalidateGameFavoriteCaches: mocks.invalidateStatus,
  invalidateGameContentCacheByGameId: mocks.invalidateContent
}))

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'

import { deadlockDetected } from '~/prisma/__tests__/support/dbErrors'
import { deleteFolder } from '~/app/api/user/profile/favorite/folder/delete'

// 事务外读的收藏关系 (带 unique_id, 用于本人的收藏状态缓存, 最多 501 条)
const relation = (gameId: number) => ({ game: { unique_id: `u${gameId}` } })
// 事务内删除之前读的全部收藏关系 (只取 game_id)
const removedRelations = (gameIds: number[]) =>
  gameIds.map((gameId) => ({ game_id: gameId }))

let events: string[] = []

beforeEach(() => {
  vi.resetAllMocks()
  events = []
  mocks.folderFindUnique.mockResolvedValue({ id: 1, user_id: 7 })
  mocks.relationFindMany.mockResolvedValue([relation(5), relation(3)])
  mocks.txRelationFindMany.mockImplementation(async () => {
    events.push('read')
    return removedRelations([5, 3])
  })
  mocks.folderDelete.mockImplementation(async () => {
    events.push('delete')
  })
  mocks.transaction.mockImplementation(async (callback) => {
    const result = await callback({
      user_game_favorite_folder: { deleteFirst: mocks.folderDelete },
      user_game_favorite_folder_relation: {
        all: mocks.txRelationFindMany
      }
    })
    events.push('commit')
    return result
  })
  mocks.invalidateContent.mockImplementation(async () => {
    events.push('invalidate-content')
  })
})

describe('deleteFolder', () => {
  // 收藏关系随级联消失, 触发器递减这些游戏的收藏数, 游戏详情内嵌这个数 (D06-02)
  it('提交之后失效收藏夹里每个游戏的详情缓存与本人的收藏状态', async () => {
    await expect(deleteFolder({ folderId: 1 }, 7)).resolves.toEqual({})

    expect(mocks.folderDelete).toHaveBeenCalledWith({ where: { id: 1 } })
    expect(mocks.txRelationFindMany).toHaveBeenCalledWith({
      where: { folder_id: 1 },
      select: { game_id: true }
    })
    expect(mocks.invalidateContent.mock.calls).toEqual([[[3, 5]]])
    // 级联会清掉收藏关系, 所以在删除之前读; 失效排在提交之后
    expect(events).toEqual(['read', 'delete', 'commit', 'invalidate-content'])
    expect(mocks.invalidateStatus).toHaveBeenCalledWith(['u5', 'u3'], 7)
    expect(mocks.bumpVersion).not.toHaveBeenCalled()
  })

  // 收藏状态缓存超过上限只换版本号; 游戏详情不受这个上限限制
  it('超过 500 条时收藏状态换版本号, 游戏详情照样逐个失效', async () => {
    const gameIds = Array.from({ length: 600 }, (_, index) => index + 1)
    mocks.relationFindMany.mockResolvedValue(
      gameIds.slice(0, 501).map((gameId) => relation(gameId))
    )
    mocks.txRelationFindMany.mockResolvedValue(removedRelations(gameIds))

    await expect(deleteFolder({ folderId: 1 }, 7)).resolves.toEqual({})

    expect(mocks.bumpVersion).toHaveBeenCalledWith(7)
    expect(mocks.invalidateStatus).not.toHaveBeenCalled()
    expect(mocks.invalidateContent.mock.calls).toEqual([[gameIds]])
  })

  // 级联经计数触发器去改 game 行, 会与拿着 game 行的事务互等 (LOCK_PROTOCOL 的 R6; 真库用例
  // 在 server/db/__tests__/lockOrder.db.test.ts)。第一轮跑完回调才被回滚: 它读到的游戏与登记的
  // 失效不带到第二轮
  it('被数据库判死锁回滚时重放, 失效按重放那一轮读到的游戏做一次', async () => {
    const conflict = deadlockDetected()
    const run = mocks.transaction.getMockImplementation()!
    mocks.transaction.mockImplementationOnce(async (callback) => {
      await run(callback)
      throw conflict
    })
    mocks.txRelationFindMany
      .mockResolvedValueOnce(removedRelations([5, 3]))
      .mockResolvedValueOnce(removedRelations([3]))

    await expect(deleteFolder({ folderId: 1 }, 7)).resolves.toEqual({})

    expect(mocks.transaction).toHaveBeenCalledTimes(2)
    expect(mocks.folderDelete).toHaveBeenCalledTimes(2)
    expect(mocks.invalidateContent.mock.calls).toEqual([[[3]]])
  })

  it('重放两次仍冲突就放弃, 把冲突抛出去', async () => {
    const conflict = deadlockDetected()
    mocks.transaction.mockRejectedValue(conflict)

    await expect(deleteFolder({ folderId: 1 }, 7)).rejects.toBe(conflict)

    expect(mocks.transaction).toHaveBeenCalledTimes(3)
    expect(mocks.invalidateContent).not.toHaveBeenCalled()
    expect(mocks.invalidateStatus).not.toHaveBeenCalled()
  })

  it('详情失效失败不影响删除结果', async () => {
    mocks.invalidateContent.mockRejectedValue(new Error('redis down'))

    await expect(deleteFolder({ folderId: 1 }, 7)).resolves.toEqual({})

    expect(mocks.invalidateStatus).toHaveBeenCalledTimes(1)
  })

  it('收藏状态失效失败不影响删除结果, 记一条 cache.invalidate_failed', async () => {
    const error = new Error('redis down')
    mocks.invalidateStatus.mockRejectedValue(error)

    await expect(deleteFolder({ folderId: 1 }, 7)).resolves.toEqual({})

    expect(kunLog).toHaveBeenCalledWith(
      'cache.invalidate_failed',
      { ns: 'game:favorite', op: 'del' },
      error
    )
  })

  it('不是自己的收藏夹时不删除、不失效', async () => {
    mocks.folderFindUnique.mockResolvedValue({ id: 1, user_id: 8 })

    await expect(deleteFolder({ folderId: 1 }, 7)).resolves.toBe(
      '您没有权限删除该收藏夹'
    )

    expect(mocks.transaction).not.toHaveBeenCalled()
    expect(mocks.invalidateContent).not.toHaveBeenCalled()
  })
})
