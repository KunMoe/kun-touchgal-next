import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user_game_favorite_folder: {
      all: findManyMock,
      count: countMock
    }
  })
)

import { getFolders } from '~/app/api/user/profile/favorite/folder/get'

const folderRow = (id: number, gameCount: number, added: boolean) => ({
  id,
  name: `收藏夹${id}`,
  description: '',
  is_public: true,
  user_id: 42,
  game: { total: gameCount, current: added ? [{ id: 100 + id }] : [] }
})

beforeEach(() => {
  vi.resetAllMocks()
  findManyMock.mockResolvedValue([])
  countMock.mockResolvedValue(0)
})

describe('getFolders', () => {
  it('没有收藏夹时返回空列表', async () => {
    await expect(getFolders({}, 42, 42)).resolves.toEqual({
      folders: [],
      total: 0
    })
  })

  it('映射 isAdd 与计数, 空收藏夹计数为 0', async () => {
    findManyMock.mockResolvedValue([
      folderRow(1, 5, true),
      folderRow(2, 0, false)
    ])

    const { folders } = await getFolders({ gameId: 7 }, 42, 42)

    // 作品数不带条件, 「在不在这个收藏夹里」只看当前这部作品
    expect(findManyMock.mock.calls[0][0].include.game).toEqual({
      combine: {
        total: { count: true },
        current: { where: { game_id: 7 }, select: { id: true } }
      }
    })
    expect(folders).toEqual([
      {
        id: 1,
        name: '收藏夹1',
        description: '',
        is_public: true,
        isAdd: true,
        _count: { game: 5 }
      },
      {
        id: 2,
        name: '收藏夹2',
        description: '',
        is_public: true,
        isAdd: false,
        _count: { game: 0 }
      }
    ])
  })

  it('本人视角不过滤 is_public, 他人视角只看公开收藏夹', async () => {
    await getFolders({}, 42, 42)
    await getFolders({}, 42, 9)

    expect(findManyMock.mock.calls[0][0].where).toEqual({ user_id: 42 })
    expect(findManyMock.mock.calls[1][0].where).toEqual({
      user_id: 42,
      is_public: true
    })
  })

  it('分页时带 offset / limit 并返回总数', async () => {
    countMock.mockResolvedValue(12)

    const { total } = await getFolders({ gameId: 7, page: 3, limit: 5 }, 42, 42)

    expect(findManyMock.mock.calls[0][0]).toMatchObject({
      orderBy: [{ created: 'desc' }, { id: 'desc' }],
      offset: 10,
      limit: 5
    })
    expect(countMock).toHaveBeenCalledWith({ where: { user_id: 42 } })
    expect(total).toBe(12)
  })

  it('不分页时不查总数', async () => {
    const { total } = await getFolders({}, 42, 42)

    // 不分页时整份取回, 顺序与分页时相同
    const args = findManyMock.mock.calls[0][0]
    expect(args.orderBy).toEqual([{ created: 'desc' }, { id: 'desc' }])
    expect(args).not.toHaveProperty('offset')
    expect(args).not.toHaveProperty('limit')
    expect(countMock).not.toHaveBeenCalled()
    expect(total).toBe(0)
  })
})
