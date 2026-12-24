import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'

const {
  findFirstMock,
  findUniqueMock,
  updateMock,
  relationFindManyMock,
  transactionMock,
  invalidateMock,
  enqueueBatchMock,
  kickDrainMock,
  gameContentMock,
  tx
} = vi.hoisted(() => {
  const updateMock = vi.fn()
  const relationFindManyMock = vi.fn()
  return {
    findFirstMock: vi.fn(),
    findUniqueMock: vi.fn(),
    updateMock,
    relationFindManyMock,
    transactionMock: vi.fn(),
    invalidateMock: vi.fn(),
    enqueueBatchMock: vi.fn(),
    kickDrainMock: vi.fn(),
    gameContentMock: vi.fn(),
    tx: {
      game_tag: { updateFirst: updateMock },
      game_tag_relation: { all: relationFindManyMock }
    }
  }
})

vi.mock('~/prisma/index', async () => {
  const { firstById, prismaModule } =
    await import('~/prisma/__tests__/support/prismaDouble')
  return prismaModule({
    game_tag: {
      first: firstById(findUniqueMock, findFirstMock)
    },
    transaction: transactionMock
  })
})

vi.mock('~/server/tag/cache', () => ({
  invalidateTagListCache: invalidateMock
}))

vi.mock('~/server/search/sync', () => ({
  enqueueSearchOutboxBatch: enqueueBatchMock,
  kickSearchOutboxDrain: kickDrainMock
}))

// 关联游戏的详情与简介内嵌标签 / 会社名, 改名与删除要失效它们 (D06-01)
vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCacheByGameId: gameContentMock
}))

import { uniqueViolation } from '~/prisma/__tests__/support/dbErrors'
import { updateTag } from '~/app/api/tag/update'

const INPUT = { tagId: 1, name: 'ADV', introduction: '', alias: ['AVG'] }
const TAG_CREATED = new Date('2026-01-01T00:00:00.000Z')
const TAG_ROW = {
  id: 1,
  name: 'ADV',
  count: 0,
  alias: ['AVG'],
  introduction: '',
  created: TAG_CREATED,
  user: null
}
const TAG = { ...TAG_ROW, created: TAG_CREATED.toISOString() }

describe('updateTag 搜索索引同步', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    findFirstMock.mockResolvedValue(null)
    findUniqueMock.mockResolvedValue({ id: 1, name: 'AVG-old', alias: [] })
    updateMock.mockResolvedValue(TAG_ROW)
    relationFindManyMock.mockResolvedValue([{ game_id: 11 }, { game_id: 12 }])
    transactionMock.mockImplementation(async (fn) => fn(tx))
    invalidateMock.mockResolvedValue(undefined)
    enqueueBatchMock.mockResolvedValue(undefined)
  })

  it('改名时在事务内为全部关联 game 入队，提交后 kick', async () => {
    await expect(updateTag(INPUT)).resolves.toEqual(TAG)

    expect(relationFindManyMock).toHaveBeenCalledWith({
      where: { tag_id: 1 },
      select: { game_id: true }
    })
    // 入队作用在事务 tx 上，与标签变更原子提交
    expect(enqueueBatchMock).toHaveBeenCalledWith(kunTxDouble(tx), [11, 12])
    expect(kickDrainMock).toHaveBeenCalledTimes(1)
    expect(invalidateMock).toHaveBeenCalledTimes(1)
    expect(gameContentMock.mock.calls).toEqual([[[11, 12]]])
  })

  it('仅改简介/别名（name 未变）不查关系、入队空数组、不 kick', async () => {
    findUniqueMock.mockResolvedValue({ id: 1, name: 'ADV', alias: [] })

    await expect(updateTag(INPUT)).resolves.toEqual(TAG)

    expect(relationFindManyMock).not.toHaveBeenCalled()
    expect(enqueueBatchMock).toHaveBeenCalledWith(kunTxDouble(tx), [])
    expect(kickDrainMock).not.toHaveBeenCalled()
    // 别名在简介里没有界面消费方, 不扇出到关联游戏 (KUN_TTL_TOLERATED)
    expect(gameContentMock).not.toHaveBeenCalled()
  })

  it('重名冲突时返回错误、不更新、不入队', async () => {
    findFirstMock.mockResolvedValue({ ...TAG, id: 2 })

    await expect(updateTag(INPUT)).resolves.toBe('这个标签已经存在了')

    expect(updateMock).not.toHaveBeenCalled()
    expect(enqueueBatchMock).not.toHaveBeenCalled()
    expect(kickDrainMock).not.toHaveBeenCalled()
  })

  it('新加的别名撞上别人的名字时拒绝, 查重排除自己', async () => {
    findUniqueMock.mockResolvedValue({ id: 1, name: 'ADV', alias: [] })
    findFirstMock.mockResolvedValue({ id: 2, name: 'avg', alias: [] })

    await expect(updateTag({ ...INPUT, alias: ['avg'] })).resolves.toBe(
      '别名「avg」已是标签「avg」的名字或别名'
    )

    expect(findFirstMock.mock.calls[0][0].where).toEqual({
      id: { not: 1 },
      OR: [{ name: { in: ['avg'] } }, { alias: { hasSome: ['avg'] } }]
    })
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('并发改名撞上 name 唯一索引时返回重名消息, 不失效缓存', async () => {
    updateMock.mockRejectedValue(uniqueViolation())

    await expect(updateTag(INPUT)).resolves.toBe('这个标签已经存在了')
    expect(invalidateMock).not.toHaveBeenCalled()
  })

  // 存量的名字与别名早已撞上别人时只改简介也要能存: 只查这次改了的
  it('没改的名字与库里已有的别名不参与查重, 大小写不同也算已有', async () => {
    findUniqueMock.mockResolvedValue({ id: 1, name: 'ADV', alias: ['AVG'] })
    findFirstMock.mockResolvedValue({ id: 2, name: 'avg', alias: ['adv'] })

    await expect(updateTag({ ...INPUT, alias: ['avg'] })).resolves.toEqual(TAG)

    expect(findFirstMock).not.toHaveBeenCalled()
  })
})
