import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch_rating: { findMany: findManyMock, count: countMock }
  }
}))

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
      skip: 30,
      take: 30
    })
  })
})
