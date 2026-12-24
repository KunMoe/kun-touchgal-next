import { beforeEach, describe, expect, it, vi } from 'vitest'
import { KUN_MAX_PAGE } from '~/validations/primitives'
import { getPointLedgerSchema } from '~/validations/user'

const { findManyMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    point_ledger: { all: findManyMock, count: countMock }
  })
)

import { getPointLedger } from '~/app/api/user/moemoepoint/ledger/get'

const UID = 7

beforeEach(() => {
  vi.resetAllMocks()
  findManyMock.mockResolvedValue([])
  countMock.mockResolvedValue(0)
})

describe('getPointLedger', () => {
  it('只查这个 uid 的流水: 精确的 select, 按 id 倒序分页, 总数与列表同一个 where', async () => {
    await getPointLedger(UID, { page: 2, limit: 20 })

    expect(findManyMock).toHaveBeenCalledTimes(1)
    expect(findManyMock).toHaveBeenCalledWith({
      where: { user_id: UID },
      select: { id: true, delta: true, reason: true, created: true },
      orderBy: [{ id: 'desc' }],
      offset: 20,
      limit: 20
    })
    expect(countMock).toHaveBeenCalledTimes(1)
    expect(countMock).toHaveBeenCalledWith({ where: { user_id: UID } })
    expect(countMock.mock.calls[0][0].where).toEqual(
      findManyMock.mock.calls[0][0].where
    )
  })

  it('返回 { entries, total }: 每行 id / delta / reason / created (ISO 字符串)', async () => {
    findManyMock.mockResolvedValue([
      {
        id: 12,
        delta: -50,
        reason: 'rename',
        created: new Date('2026-12-12T03:04:05.678Z')
      },
      {
        id: 9,
        delta: 3,
        reason: 'carry_over',
        created: new Date('2026-12-01T00:00:00.000Z')
      }
    ])
    countMock.mockResolvedValue(42)

    await expect(getPointLedger(UID, { page: 1, limit: 2 })).resolves.toEqual({
      entries: [
        {
          id: 12,
          delta: -50,
          reason: 'rename',
          created: '2026-12-12T03:04:05.678Z'
        },
        {
          id: 9,
          delta: 3,
          reason: 'carry_over',
          created: '2026-12-01T00:00:00.000Z'
        }
      ],
      total: 42
    })
  })
})

describe('getPointLedgerSchema', () => {
  it('收字符串形式的页码与每页数量, 每页至多 50 条', () => {
    expect(getPointLedgerSchema.parse({ page: '3', limit: '50' })).toEqual({
      page: 3,
      limit: 50
    })
  })

  it.each([
    [{ page: 1, limit: 51 }, '每页数量须为 1～50 的整数'],
    [{ page: 1, limit: 0 }, '每页数量须为 1～50 的整数'],
    [{ page: 0, limit: 10 }, '页码无效'],
    [{ page: KUN_MAX_PAGE + 1, limit: 10 }, '页码无效'],
    [{ page: 1.5, limit: 10 }, '页码无效']
  ])('拒绝 %o', (input, message) => {
    const result = getPointLedgerSchema.safeParse(input)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0].message).toBe(message)
  })

  it('不收 uid: 带来的 uid 被丢掉, 查谁只由会话决定', () => {
    expect(getPointLedgerSchema.parse({ page: 1, limit: 10, uid: 99 })).toEqual(
      { page: 1, limit: 10 }
    )
  })
})
