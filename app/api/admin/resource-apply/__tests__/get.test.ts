import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_resource: {
      all: findManyMock,
      count: countMock
    }
  })
)

import { getGameResourceApply } from '~/app/api/admin/resource-apply/get'
import { adminResourceApplyPaginationSchema } from '~/validations/admin'
import { RESOURCE_STATUS } from '~/constants/contentStatus'

describe('getGameResourceApply 查询过滤', () => {
  beforeEach(() => {
    findManyMock.mockReset().mockResolvedValue([])
    countMock.mockReset().mockResolvedValue(0)
  })

  it('无 search 时仅按待初审状态全量查询, 不附带 game 分级过滤', async () => {
    const input = adminResourceApplyPaginationSchema.parse({
      page: 2,
      limit: 30
    })
    await getGameResourceApply(input)

    const args = findManyMock.mock.calls[0][0]
    expect(args.where).toEqual({ status: RESOURCE_STATUS.awaitingApproval })
    expect(args.offset).toBe(30)
    expect(args.limit).toBe(30)
    expect(countMock.mock.calls[0][0].where).toEqual(args.where)
  })

  it('有 search 时按链接与 hash 过滤并保持全量口径, 列表与总数同一个 where', async () => {
    const input = adminResourceApplyPaginationSchema.parse({
      page: 1,
      limit: 50,
      search: 'pan.example.com'
    })
    await getGameResourceApply(input)

    const args = findManyMock.mock.calls[0][0]
    expect(args.where).toEqual({
      status: RESOURCE_STATUS.awaitingApproval,
      links: {
        some: {
          OR: [
            { content: { ilike: '%pan.example.com%' } },
            { hash: { ilike: '%pan.example.com%' } }
          ]
        }
      }
    })
    expect(countMock.mock.calls[0][0].where).toEqual(args.where)
  })
})
