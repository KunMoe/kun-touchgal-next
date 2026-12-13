import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch_resource: {
      findMany: findManyMock,
      count: countMock
    }
  }
}))

import { getPatchResourceApply } from '~/app/api/admin/resource-apply/get'
import { adminResourceApplyPaginationSchema } from '~/validations/admin'
import { RESOURCE_STATUS } from '~/constants/contentStatus'

describe('getPatchResourceApply 查询过滤', () => {
  beforeEach(() => {
    findManyMock.mockReset().mockResolvedValue([])
    countMock.mockReset().mockResolvedValue(0)
  })

  it('无 search 时仅按待初审状态全量查询, 不附带 patch 分级过滤', async () => {
    const input = adminResourceApplyPaginationSchema.parse({
      page: 2,
      limit: 30
    })
    await getPatchResourceApply(input)

    const args = findManyMock.mock.calls[0][0]
    expect(args.where).toEqual({ status: RESOURCE_STATUS.awaitingApproval })
    expect(args.skip).toBe(30)
    expect(args.take).toBe(30)
    expect(countMock.mock.calls[0][0].where).toEqual(args.where)
  })

  it('有 search 时按链接与 hash 过滤并保持全量口径, count 与 findMany 同 where', async () => {
    const input = adminResourceApplyPaginationSchema.parse({
      page: 1,
      limit: 50,
      search: 'pan.example.com'
    })
    await getPatchResourceApply(input)

    const args = findManyMock.mock.calls[0][0]
    expect(args.where).toEqual({
      status: RESOURCE_STATUS.awaitingApproval,
      links: {
        some: {
          OR: [
            { content: { contains: 'pan.example.com', mode: 'insensitive' } },
            { hash: { contains: 'pan.example.com', mode: 'insensitive' } }
          ]
        }
      }
    })
    expect(countMock.mock.calls[0][0].where).toEqual(args.where)
  })
})
