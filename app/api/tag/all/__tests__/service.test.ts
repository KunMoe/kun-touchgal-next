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
    game_tag: {
      all: findManyMock,
      count: countMock
    }
  })
)

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { getTagListCacheKey, invalidateTagListCache } from '~/server/tag/cache'
import { getTag } from '~/app/api/tag/all/service'
import { PUBLIC_VISIBILITY } from '~/server/viewer/gameVisibility'

const TAGS = [{ id: 1, name: 'ADV', count: 7, alias: ['AVG'] }]
const RESPONSE = { tags: TAGS, total: 1 }

describe('getTag', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    findManyMock.mockResolvedValue(TAGS)
    countMock.mockResolvedValue(1)
    getKvMock.mockResolvedValue(null)
    setKvMock.mockResolvedValue(undefined)
    delKvMock.mockResolvedValue(undefined)
  })

  it('skips the shared cache but still applies blocked tags when any tag is blocked', async () => {
    const response = await getTag(
      { page: 1, limit: 100 },
      {
        contentLimit: 'sfw',
        blockedTagIds: [8, 9]
      }
    )

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { notIn: [8, 9] } } })
    )
    expect(getKvMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('queries the selected page and writes the response for 300 seconds on cache miss', async () => {
    const response = await getTag({ page: 2, limit: 100 }, PUBLIC_VISIBILITY)

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).toHaveBeenCalledWith({
      where: { id: { notIn: [] } },
      limit: 100,
      offset: 100,
      // 同计数的标签大量并列: 只按 count 排序时 offset / limit 会跨页重复或漏掉, 须带 id 决胜
      orderBy: [{ count: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        name: true,
        count: true,
        alias: true
      }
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

    const response = await getTag({ page: 1, limit: 100 }, PUBLIC_VISIBILITY)

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).not.toHaveBeenCalled()
    expect(countMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('isolates the cache key by page and limit', async () => {
    const keys = await Promise.all([
      getTagListCacheKey({ page: 1, limit: 100 }),
      getTagListCacheKey({ page: 2, limit: 100 }),
      getTagListCacheKey({ page: 1, limit: 50 })
    ])

    expect(new Set(keys).size).toBe(3)
  })

  // P03-03: 页码与每页条数由客户端任取, 界面不会发的值直连回源, 连版本键都不读
  it.each([
    { page: 201, limit: 100 },
    { page: 9999999, limit: 100 },
    { page: 1, limit: 99 }
  ])('does not touch redis for page $page × limit $limit', async (input) => {
    const response = await getTag(input, PUBLIC_VISIBILITY)

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).toHaveBeenCalledTimes(1)
    expect(getKvMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('bounds the shared keys to the first 200 pages', async () => {
    for (let page = 1; page <= 250; page++) {
      for (const limit of [1, 50, 99, 100]) {
        await getTag({ page, limit }, PUBLIC_VISIBILITY)
      }
    }

    expect(new Set(setKvMock.mock.calls.map(([key]) => key)).size).toBe(200)
  })

  it('queries directly and skips cache writes when the version read fails', async () => {
    getKvMock.mockRejectedValueOnce(new Error('redis down'))

    const response = await getTag({ page: 1, limit: 100 }, PUBLIC_VISIBILITY)

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).toHaveBeenCalledTimes(1)
    expect(getKvMock).toHaveBeenCalledTimes(1)
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('queries directly and skips cache writes when the list read fails', async () => {
    getKvMock
      .mockResolvedValueOnce('version-1')
      .mockRejectedValueOnce(new Error('redis down'))

    const response = await getTag({ page: 1, limit: 100 }, PUBLIC_VISIBILITY)

    expect(response).toEqual(RESPONSE)
    expect(findManyMock).toHaveBeenCalledTimes(1)
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('deletes an invalid payload and heals the cache from Prisma', async () => {
    getKvMock.mockResolvedValueOnce('version-1').mockResolvedValueOnce('{')

    const response = await getTag({ page: 1, limit: 100 }, PUBLIC_VISIBILITY)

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

    await expect(
      getTag({ page: 1, limit: 100 }, PUBLIC_VISIBILITY)
    ).resolves.toEqual(RESPONSE)
  })

  it('bumps the version and absorbs Redis invalidation failures', async () => {
    await invalidateTagListCache()

    expect(setKvMock).toHaveBeenCalledWith(
      'tag:list:version',
      expect.any(String)
    )

    setKvMock.mockRejectedValueOnce(new Error('redis down'))
    await expect(invalidateTagListCache()).resolves.toBeUndefined()
  })
})
