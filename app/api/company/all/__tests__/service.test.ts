import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, countMock, getKvMock, setKvMock, delKvMock } = vi.hoisted(
  () => ({
    findManyMock: vi.fn(),
    countMock: vi.fn(),
    getKvMock: vi.fn(),
    setKvMock: vi.fn(),
    delKvMock: vi.fn()
  })
)

vi.mock('~/lib/redis', () => ({
  getKv: getKvMock,
  setKv: setKvMock,
  delKv: delKvMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_company: {
      all: findManyMock,
      count: countMock
    }
  })
)

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import {
  getCompanyListCacheKey,
  invalidateCompanyListCache
} from '~/server/company/cache'
import { getCompany } from '~/app/api/company/all/service'

const COMPANIES = [{ id: 1, name: 'Key', count: 7, alias: ['VisualArt’s/Key'] }]
const RESPONSE = { companies: COMPANIES, total: 1 }

describe('getCompany', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    findManyMock.mockResolvedValue(COMPANIES)
    countMock.mockResolvedValue(1)
    getKvMock.mockResolvedValue(null)
    setKvMock.mockResolvedValue(undefined)
    delKvMock.mockResolvedValue(undefined)
  })

  it('queries the selected page and writes the response for 300 seconds on cache miss', async () => {
    const response = await getCompany({ page: 2, limit: 100 })

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).toHaveBeenCalledWith({
      limit: 100,
      offset: 100,
      select: {
        id: true,
        name: true,
        count: true,
        alias: true
      },
      // 同计数的会社大量并列: 只按 count 排序时 skip/take 会跨页重复或漏掉, 须带 id 决胜
      orderBy: [{ count: 'desc' }, { id: 'desc' }]
    })
    const cacheKey = getKvMock.mock.calls[1][0] as string
    expect(setKvMock).toHaveBeenCalledWith(
      cacheKey,
      JSON.stringify(RESPONSE),
      300
    )
  })

  it('returns a cached response without querying Prisma', async () => {
    getKvMock
      .mockResolvedValueOnce('version-1')
      .mockResolvedValueOnce(JSON.stringify(RESPONSE))

    const response = await getCompany({ page: 1, limit: 100 })

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).not.toHaveBeenCalled()
    expect(countMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('isolates pages and limits in cache keys', async () => {
    const keys = await Promise.all([
      getCompanyListCacheKey({ page: 1, limit: 100 }),
      getCompanyListCacheKey({ page: 2, limit: 100 }),
      getCompanyListCacheKey({ page: 1, limit: 50 })
    ])

    expect(new Set(keys).size).toBe(3)
  })

  // P03-03: 页码与每页条数由客户端任取, 界面不会发的值直连回源, 连版本键都不读
  it.each([
    { page: 201, limit: 100 },
    { page: 9999999, limit: 100 },
    { page: 1, limit: 99 }
  ])('does not touch redis for page $page × limit $limit', async (input) => {
    const response = await getCompany(input)

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).toHaveBeenCalledTimes(1)
    expect(getKvMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('bounds the shared keys to the first 200 pages', async () => {
    for (let page = 1; page <= 250; page++) {
      for (const limit of [1, 50, 99, 100]) {
        await getCompany({ page, limit })
      }
    }

    expect(new Set(setKvMock.mock.calls.map(([key]) => key)).size).toBe(200)
  })

  it('queries directly and skips cache writes when the version read fails', async () => {
    getKvMock.mockRejectedValueOnce(new Error('redis down'))

    const response = await getCompany({ page: 1, limit: 100 })

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).toHaveBeenCalledTimes(1)
    expect(getKvMock).toHaveBeenCalledTimes(1)
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('queries directly and skips cache writes when the list read fails', async () => {
    getKvMock
      .mockResolvedValueOnce('version-1')
      .mockRejectedValueOnce(new Error('redis down'))

    const response = await getCompany({ page: 1, limit: 100 })

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).toHaveBeenCalledTimes(1)
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('deletes an invalid payload and heals the cache from Prisma', async () => {
    getKvMock.mockResolvedValueOnce('version-1').mockResolvedValueOnce('{')

    const response = await getCompany({ page: 1, limit: 100 })

    const cacheKey = getKvMock.mock.calls[1][0] as string
    expect(response).toEqual(RESPONSE)
    expect(delKvMock).toHaveBeenCalledWith(cacheKey)
    expect(setKvMock).toHaveBeenCalledWith(
      cacheKey,
      JSON.stringify(RESPONSE),
      300
    )
  })

  it('returns the database response when the cache write fails', async () => {
    setKvMock.mockRejectedValueOnce(new Error('redis down'))

    await expect(getCompany({ page: 1, limit: 100 })).resolves.toEqual(RESPONSE)
  })

  it('bumps the version and absorbs Redis invalidation failures', async () => {
    await invalidateCompanyListCache()

    expect(setKvMock).toHaveBeenCalledWith(
      'company:list:version',
      expect.any(String)
    )

    setKvMock.mockRejectedValueOnce(new Error('redis down'))
    await expect(invalidateCompanyListCache()).resolves.toBeUndefined()
  })
})
