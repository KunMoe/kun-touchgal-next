import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_rating: { all: findManyMock, count: countMock }
  })
)

import { getRating } from '~/app/api/admin/rating/get'

beforeEach(() => {
  vi.resetAllMocks()
  findManyMock.mockResolvedValue([])
  countMock.mockResolvedValue(0)
})

describe('后台评价列表的排序', () => {
  it('只按主键, 不排序整张表', async () => {
    await getRating({ page: 2, limit: 30, searchType: 'content' })

    expect(findManyMock.mock.calls[0][0]).toMatchObject({
      orderBy: [{ id: 'desc' }],
      offset: 30,
      limit: 30
    })
  })
})
