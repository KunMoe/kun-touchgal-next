import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'

const {
  parseGetMock,
  parsePostMock,
  parsePutMock,
  parseDeleteMock,
  verifyHeaderCookieMock,
  findFirstMock,
  findUniqueMock,
  createMock,
  updateMock,
  deleteMock,
  relationFindManyMock,
  transactionMock,
  invalidateMock,
  enqueueBatchMock,
  kickDrainMock,
  gameContentMock,
  tx
} = vi.hoisted(() => {
  const updateMock = vi.fn()
  const deleteMock = vi.fn()
  const relationFindManyMock = vi.fn()
  return {
    parseGetMock: vi.fn(),
    parsePostMock: vi.fn(),
    parsePutMock: vi.fn(),
    parseDeleteMock: vi.fn(),
    verifyHeaderCookieMock: vi.fn(),
    findFirstMock: vi.fn(),
    findUniqueMock: vi.fn(),
    createMock: vi.fn(),
    updateMock,
    deleteMock,
    relationFindManyMock,
    transactionMock: vi.fn(),
    invalidateMock: vi.fn(),
    enqueueBatchMock: vi.fn(),
    kickDrainMock: vi.fn(),
    gameContentMock: vi.fn(),
    tx: {
      game_company: { updateFirst: updateMock, deleteFirst: deleteMock },
      game_company_relation: { all: relationFindManyMock }
    }
  }
})

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParseGetQuery: parseGetMock,
  kunParsePostBody: parsePostMock,
  kunParsePutBody: parsePutMock,
  kunParseDeleteQuery: parseDeleteMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma', async () => {
  const { firstById, prismaModule } =
    await import('~/prisma/__tests__/support/prismaDouble')
  return prismaModule({
    game_company: {
      first: firstById(findUniqueMock, findFirstMock),
      create: createMock
    },
    transaction: transactionMock
  })
})

vi.mock('~/server/search/sync', () => ({
  enqueueSearchOutboxBatch: enqueueBatchMock,
  kickSearchOutboxDrain: kickDrainMock
}))

vi.mock('~/app/api/company/service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/app/api/company/service')>()),
  getCompanyById: vi.fn()
}))

vi.mock('~/server/company/cache', () => ({
  invalidateCompanyListCache: invalidateMock
}))

// 关联游戏的简介内嵌会社名, 改名与删除要失效它们
vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCacheByGameId: gameContentMock
}))

import { uniqueViolation } from '~/prisma/__tests__/support/dbErrors'
import { DELETE, POST, PUT } from '~/app/api/company/route'

const CREATE_INPUT = {
  name: 'Key',
  primary_language: ['ja'],
  introduction: '',
  alias: [],
  official_website: [],
  parent_brand: []
}
const COMPANY = { id: 1, name: 'Key', count: 0, alias: [] }
const COMPANY_DETAIL_ROW = {
  ...COMPANY,
  introduction: '',
  primary_language: ['ja'],
  official_website: [],
  parent_brand: [],
  created: new Date('2026-01-01T00:00:00.000Z'),
  user: null
}
const request = new Request('http://localhost') as unknown as Parameters<
  typeof POST
>[0]

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue({ uid: 7, role: 3 })
  findFirstMock.mockResolvedValue(null)
  findUniqueMock.mockResolvedValue({
    id: 1,
    name: 'Key-old',
    alias: [],
    parent_brand: []
  })
  createMock.mockResolvedValue(COMPANY)
  updateMock.mockResolvedValue(COMPANY_DETAIL_ROW)
  deleteMock.mockResolvedValue(COMPANY)
  relationFindManyMock.mockResolvedValue([{ game_id: 11 }, { game_id: 12 }])
  transactionMock.mockImplementation(async (fn) => fn(tx))
  invalidateMock.mockResolvedValue(undefined)
  enqueueBatchMock.mockResolvedValue(undefined)
  parsePostMock.mockResolvedValue(CREATE_INPUT)
  parsePutMock.mockResolvedValue({ ...CREATE_INPUT, companyId: 1 })
  parseDeleteMock.mockReturnValue({ companyId: 1 })
})

describe('company list cache invalidation', () => {
  it('invalidates only after a company is created', async () => {
    const events: string[] = []
    createMock.mockImplementation(async () => {
      events.push('database-write')
      return COMPANY
    })
    invalidateMock.mockImplementation(async () => {
      events.push('cache-invalidation')
    })

    const response = await POST(request)

    expect(await response.json()).toEqual(COMPANY)
    expect(events).toEqual(['database-write', 'cache-invalidation'])
  })

  it('does not invalidate when creation finds an existing company', async () => {
    findFirstMock.mockResolvedValue(COMPANY)

    const response = await POST(request)

    expect(await response.json()).toBe('这个会社已经存在了')
    expect(createMock).not.toHaveBeenCalled()
    expect(invalidateMock).not.toHaveBeenCalled()
  })

  it('invalidates after a company update succeeds', async () => {
    await PUT(request)

    expect(updateMock).toHaveBeenCalledTimes(1)
    expect(invalidateMock).toHaveBeenCalledTimes(1)
  })

  it('returns the duplicate message when a concurrent rename hits the unique index', async () => {
    updateMock.mockRejectedValue(uniqueViolation())

    const response = await PUT(request)

    expect(await response.json()).toBe('这个会社已经存在了')
    expect(invalidateMock).not.toHaveBeenCalled()
  })

  it('rejects a rename onto the name or alias of another company', async () => {
    findFirstMock.mockResolvedValue({
      id: 2,
      name: 'VisualArts',
      alias: ['key']
    })

    const response = await PUT(request)

    expect(await response.json()).toBe('这个会社已经存在了')
    expect(findFirstMock.mock.calls[0][0].where).toMatchObject({
      id: { not: 1 }
    })
    expect(updateMock).not.toHaveBeenCalled()
  })

  // 存量里自己的名字就是别人的别名: 没改名就不拦
  it('saves an unrenamed company whose name is an alias of another', async () => {
    findUniqueMock.mockResolvedValue({ id: 1, name: 'Key', alias: [] })
    findFirstMock.mockResolvedValue({
      id: 2,
      name: 'VisualArts',
      alias: ['key']
    })

    const response = await PUT(request)

    expect(await response.json()).toMatchObject({ id: 1, name: 'Key' })
    expect(updateMock).toHaveBeenCalledTimes(1)
  })

  it('invalidates after a company deletion succeeds', async () => {
    await DELETE(request)

    expect(deleteMock).toHaveBeenCalledWith({ where: { id: 1 } })
    expect(invalidateMock).toHaveBeenCalledTimes(1)
  })

  it('does not invalidate when the database write fails', async () => {
    createMock.mockRejectedValue(new Error('database down'))

    await expect(POST(request)).rejects.toThrow('database down')
    expect(invalidateMock).not.toHaveBeenCalled()
  })
})

describe('company search index sync', () => {
  it('rename enqueues all related games inside the tx and kicks drain', async () => {
    await PUT(request)

    expect(relationFindManyMock).toHaveBeenCalledWith({
      where: { company_id: 1 },
      select: { game_id: true }
    })
    // 入队作用在事务 tx 上，与会社变更原子提交
    expect(enqueueBatchMock).toHaveBeenCalledWith(kunTxDouble(tx), [11, 12])
    expect(kickDrainMock).toHaveBeenCalledTimes(1)
    expect(gameContentMock.mock.calls).toEqual([[[11, 12]]])
  })

  // 索引文档的会社一栏写着别名与母品牌: 只改它们, 关联 game 的文档也要重建。
  // 作品页的简介只内嵌会社名, 详情缓存不用失效
  it.each([
    ['alias', { alias: ['key社', '键社'] }],
    ['parent brand', { parent_brand: ['visual arts'] }],
    ['removed alias', { alias: [] }]
  ])(
    '%s change without rename enqueues related games, leaves detail caches',
    async (_name, changed) => {
      findUniqueMock.mockResolvedValue({
        id: 1,
        name: 'Key',
        alias: ['key社'],
        parent_brand: ['va']
      })
      parsePutMock.mockResolvedValue({
        ...CREATE_INPUT,
        companyId: 1,
        alias: ['key社'],
        parent_brand: ['va'],
        ...changed
      })

      await PUT(request)

      expect(enqueueBatchMock).toHaveBeenCalledWith(kunTxDouble(tx), [11, 12])
      expect(kickDrainMock).toHaveBeenCalledTimes(1)
      expect(gameContentMock).not.toHaveBeenCalled()
    }
  )

  it('update that keeps name, alias and parent brand enqueues nothing and does not kick', async () => {
    findUniqueMock.mockResolvedValue({
      id: 1,
      name: 'Key',
      alias: ['key社'],
      parent_brand: ['va']
    })
    parsePutMock.mockResolvedValue({
      ...CREATE_INPUT,
      companyId: 1,
      introduction: '新的简介',
      official_website: ['https://key.visualarts.gr.jp'],
      alias: ['key社'],
      parent_brand: ['va']
    })

    await PUT(request)

    expect(relationFindManyMock).not.toHaveBeenCalled()
    expect(enqueueBatchMock).toHaveBeenCalledWith(kunTxDouble(tx), [])
    expect(kickDrainMock).not.toHaveBeenCalled()
    expect(gameContentMock).not.toHaveBeenCalled()
  })

  // 没有默认值的数组列建行时省略就是 NULL: 与空列表是同一回事, 不算变化
  it('treats a NULL alias or parent brand column as an empty list', async () => {
    findUniqueMock.mockResolvedValue({
      id: 1,
      name: 'Key',
      alias: null,
      parent_brand: null
    })

    await PUT(request)

    expect(enqueueBatchMock).toHaveBeenCalledWith(kunTxDouble(tx), [])
    expect(kickDrainMock).not.toHaveBeenCalled()
  })

  it('delete reads relations before deletion, enqueues and kicks', async () => {
    const events: string[] = []
    relationFindManyMock.mockImplementation(async () => {
      events.push('relation-read')
      return [{ game_id: 11 }, { game_id: 12 }]
    })
    deleteMock.mockImplementation(async () => {
      events.push('company-delete')
      return COMPANY
    })

    await DELETE(request)

    // Cascade 会随删除清掉关系行，关联 game 必须在删除前读取
    expect(events).toEqual(['relation-read', 'company-delete'])
    expect(enqueueBatchMock).toHaveBeenCalledWith(kunTxDouble(tx), [11, 12])
    expect(kickDrainMock).toHaveBeenCalledTimes(1)
    expect(gameContentMock.mock.calls).toEqual([[[11, 12]]])
  })

  it('delete failure rolls back without kicking drain', async () => {
    deleteMock.mockRejectedValue(new Error('not found'))

    const response = await DELETE(request)

    expect(await response.json()).toBe('未找到对应的会社')
    expect(kickDrainMock).not.toHaveBeenCalled()
    expect(invalidateMock).not.toHaveBeenCalled()
    expect(gameContentMock).not.toHaveBeenCalled()
  })
})
