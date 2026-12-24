import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  getKvMock,
  getKvsMock,
  setKvMock,
  setKvIfAbsentMock,
  delKvMock,
  acquireKvLockMock,
  releaseKvLockMock,
  resourceFindManyMock,
  resourceCountMock,
  recordOutcomeMock
} = vi.hoisted(() => ({
  getKvMock: vi.fn(),
  getKvsMock: vi.fn(),
  setKvMock: vi.fn(),
  setKvIfAbsentMock: vi.fn(),
  delKvMock: vi.fn(),
  acquireKvLockMock: vi.fn(),
  releaseKvLockMock: vi.fn(),
  resourceFindManyMock: vi.fn(),
  resourceCountMock: vi.fn(),
  recordOutcomeMock: vi.fn()
}))

vi.mock('~/lib/redis', () => ({
  getKv: getKvMock,
  getKvs: getKvsMock,
  setKv: setKvMock,
  setKvIfAbsent: setKvIfAbsentMock,
  delKv: delKvMock,
  acquireKvLock: acquireKvLockMock,
  releaseKvLock: releaseKvLockMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_resource: {
      all: resourceFindManyMock,
      count: resourceCountMock
    }
  })
)

vi.mock('~/server/cache/stats', () => ({
  kunRecordCacheOutcome: recordOutcomeMock
}))

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { getGameResource } from '~/app/api/resource/service'
import { toPublicListView } from '~/server/viewer/gameVisibility'

// 分级不限、无屏蔽标签的共享视角
const ALL_VIEW = toPublicListView({ contentLimit: null, blockedTagIds: [] })

const blockedView = (count: number) =>
  toPublicListView({
    contentLimit: null,
    blockedTagIds: Array.from({ length: count }, (_, index) => index + 1)
  })

const INPUT = {
  sortField: 'created',
  sortOrder: 'desc',
  page: 1,
  limit: 50
} as const

const EMPTY_RESPONSE = { resources: [], total: 0 }
const CACHED_RESPONSE = { resources: [{ id: 1 }], total: 1 }

const getRequestedCacheKey = () => getKvMock.mock.calls[0][0] as string

const recordedOutcomes = () =>
  recordOutcomeMock.mock.calls.map((call) => [call[0], call[1]])

describe('getGameResource', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getKvsMock.mockResolvedValue([null, null])
    resourceFindManyMock.mockResolvedValue([])
    resourceCountMock.mockResolvedValue(0)
    setKvMock.mockResolvedValue(undefined)
    setKvIfAbsentMock.mockResolvedValue(true)
    releaseKvLockMock.mockResolvedValue(undefined)
  })

  it('skips the shared cache entirely when any tag is blocked', async () => {
    const response = await getGameResource(INPUT, blockedView(1))

    expect(response).toEqual(EMPTY_RESPONSE)
    expect(resourceFindManyMock).toHaveBeenCalledTimes(1)
    // 连缓存版本号都不再读取
    expect(getKvsMock).not.toHaveBeenCalled()
    expect(getKvMock).not.toHaveBeenCalled()
    expect(acquireKvLockMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
    expect(recordedOutcomes()).toEqual([['resource:list', 'direct']])
  })

  it('skips the shared cache for large blocked tag sets too', async () => {
    const response = await getGameResource(INPUT, blockedView(60))

    expect(response).toEqual(EMPTY_RESPONSE)
    expect(resourceFindManyMock).toHaveBeenCalledTimes(1)
    expect(getKvsMock).not.toHaveBeenCalled()
    expect(getKvMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })

  // P03-03: 页码与每页条数由客户端任取, 界面不会发的值直连回源, 连版本键都不读
  it.each([
    ['第 11 页', { page: 11 }],
    ['最大页码', { page: 9999999 }],
    ['非界面的每页条数', { limit: 49 }]
  ])('does not touch redis for %s', async (_name, patch) => {
    const response = await getGameResource({ ...INPUT, ...patch }, ALL_VIEW)

    expect(response).toEqual(EMPTY_RESPONSE)
    expect(resourceFindManyMock).toHaveBeenCalledTimes(1)
    expect(getKvsMock).not.toHaveBeenCalled()
    expect(getKvMock).not.toHaveBeenCalled()
    expect(acquireKvLockMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
    expect(recordedOutcomes()).toEqual([['resource:list', 'direct']])
  })

  it('bounds the shared keys of one viewer to sort × first 10 pages', async () => {
    getKvMock.mockResolvedValue(JSON.stringify(CACHED_RESPONSE))

    for (const sortField of ['created', 'download', 'like'] as const) {
      for (const sortOrder of ['asc', 'desc'] as const) {
        for (let page = 1; page <= 20; page++) {
          for (let limit = 1; limit <= 50; limit++) {
            await getGameResource(
              { sortField, sortOrder, page, limit },
              ALL_VIEW
            )
          }
        }
      }
    }

    expect(new Set(getKvMock.mock.calls.map(([key]) => key)).size).toBe(
      3 * 2 * 10
    )
  })

  it('returns cached response without querying or locking', async () => {
    getKvMock.mockResolvedValue(JSON.stringify(CACHED_RESPONSE))

    const response = await getGameResource(INPUT, ALL_VIEW)

    expect(response).toEqual(CACHED_RESPONSE)
    expect(acquireKvLockMock).not.toHaveBeenCalled()
    expect(resourceFindManyMock).not.toHaveBeenCalled()
    expect(recordedOutcomes()).toEqual([['resource:list', 'hit']])
  })

  it.each(['download', 'like'] as const)(
    'records %s-sorted reads under the stats namespace',
    async (sortField) => {
      getKvMock.mockResolvedValue(JSON.stringify(CACHED_RESPONSE))

      await getGameResource({ ...INPUT, sortField }, ALL_VIEW)

      expect(recordedOutcomes()).toEqual([['resource:list:stats', 'hit']])
    }
  )

  // 这两种排序不再带全站的统计版本: 每次下载 / 点赞都换一次版本, 缓存从来没有命中过
  it.each(['created', 'download', 'like'] as const)(
    'keys %s-sorted lists by the content version only',
    async (sortField) => {
      getKvMock.mockResolvedValue(JSON.stringify(CACHED_RESPONSE))

      await getGameResource({ ...INPUT, sortField }, ALL_VIEW)

      expect(getKvsMock.mock.calls).toEqual([
        [['resource:list:version:content']]
      ])
    }
  )

  it('queries once and writes cache when the lock is acquired on miss', async () => {
    getKvMock.mockResolvedValue(null)
    acquireKvLockMock.mockResolvedValue('token-1')

    const response = await getGameResource(INPUT, ALL_VIEW)

    const cacheKey = getRequestedCacheKey()
    expect(response).toEqual(EMPTY_RESPONSE)
    expect(acquireKvLockMock).toHaveBeenCalledWith(`${cacheKey}:lock`, 10)
    expect(resourceFindManyMock).toHaveBeenCalledTimes(1)
    expect(resourceCountMock).toHaveBeenCalledTimes(1)
    expect(setKvMock).toHaveBeenCalledWith(
      cacheKey,
      JSON.stringify(response),
      60
    )
    expect(releaseKvLockMock).toHaveBeenCalledWith(
      `${cacheKey}:lock`,
      'token-1'
    )
    expect(recordedOutcomes()).toEqual([['resource:list', 'miss']])
  })

  // C15: 资源级的点赞数 / 链接数从未被渲染, 不查; 上传者的资源数仍被渲染, 须保留
  it('does not count resource-level relations but keeps the uploader resource count', async () => {
    getKvMock.mockResolvedValue(null)
    acquireKvLockMock.mockResolvedValue('token-1')

    await getGameResource(INPUT, ALL_VIEW)

    expect(resourceFindManyMock).toHaveBeenCalledTimes(1)
    const { select } = resourceFindManyMock.mock.calls[0][0]
    expect(select).not.toHaveProperty('like_by')
    expect(select.links).not.toHaveProperty('count')
    expect(select.user.select.game_resource).toStrictEqual({ count: true })
  })

  it('still sorts by like count via the like_by relation when sortField is like', async () => {
    getKvMock.mockResolvedValue(null)
    acquireKvLockMock.mockResolvedValue('token-1')

    await getGameResource(
      { ...INPUT, sortField: 'like', sortOrder: 'asc' },
      ALL_VIEW
    )

    expect(resourceFindManyMock).toHaveBeenCalledTimes(1)
    expect(resourceFindManyMock.mock.calls[0][0].orderBy).toStrictEqual([
      { like_by: { count: 'asc' } },
      { id: 'asc' }
    ])
  })

  // 点赞 / 下载数大量并列, 去掉 id 兜底后并列项顺序随执行计划漂移, 翻页重复或漏项
  it.each([
    ['created', 'desc'],
    ['download', 'desc'],
    ['download', 'asc']
  ] as const)(
    'breaks %s %s ties by id in the same direction',
    async (sortField, sortOrder) => {
      getKvMock.mockResolvedValue(null)
      acquireKvLockMock.mockResolvedValue('token-1')

      await getGameResource({ ...INPUT, sortField, sortOrder }, ALL_VIEW)

      expect(resourceFindManyMock.mock.calls[0][0].orderBy).toStrictEqual([
        { [sortField]: sortOrder },
        { id: sortOrder }
      ])
    }
  )

  it('waits and returns the cache written by the lock holder', async () => {
    getKvMock
      .mockResolvedValueOnce(null)
      .mockResolvedValue(JSON.stringify(CACHED_RESPONSE))
    acquireKvLockMock.mockResolvedValue(null)

    const response = await getGameResource(INPUT, ALL_VIEW)

    expect(response).toEqual(CACHED_RESPONSE)
    expect(resourceFindManyMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
    expect(setKvIfAbsentMock).not.toHaveBeenCalled()
    expect(recordedOutcomes()).toEqual([['resource:list', 'wait']])
  })

  it('falls back to the database and heals the cache when the wait times out', async () => {
    getKvMock.mockResolvedValue(null)
    acquireKvLockMock.mockResolvedValue(null)

    const response = await getGameResource(INPUT, ALL_VIEW)

    expect(response).toEqual(EMPTY_RESPONSE)
    expect(getKvMock).toHaveBeenCalledTimes(4)
    expect(resourceFindManyMock).toHaveBeenCalledTimes(1)
    expect(setKvMock).not.toHaveBeenCalled()
    expect(setKvIfAbsentMock).toHaveBeenCalledWith(
      getRequestedCacheKey(),
      JSON.stringify(response),
      60
    )
    expect(releaseKvLockMock).not.toHaveBeenCalled()
    expect(recordedOutcomes()).toEqual([['resource:list', 'miss']])
  })

  it('bypasses cache and singleflight for personalized viewers', async () => {
    const response = await getGameResource(INPUT, {
      kind: 'personal',
      visibility: { contentLimit: null, blockedTagIds: [] },
      viewer: { uid: 1, role: 3 }
    })

    expect(response).toEqual(EMPTY_RESPONSE)
    expect(getKvsMock).not.toHaveBeenCalled()
    expect(getKvMock).not.toHaveBeenCalled()
    expect(acquireKvLockMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
    expect(resourceFindManyMock).toHaveBeenCalledTimes(1)
    expect(resourceFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: { in: [0, 2, 3] } })
      })
    )
    expect(recordedOutcomes()).toEqual([['resource:list', 'direct']])
  })

  it('skips singleflight when the cache version read fails', async () => {
    getKvsMock.mockRejectedValue(new Error('redis down'))

    const response = await getGameResource(INPUT, ALL_VIEW)

    expect(response).toEqual(EMPTY_RESPONSE)
    expect(getKvMock).not.toHaveBeenCalled()
    expect(acquireKvLockMock).not.toHaveBeenCalled()
    expect(resourceFindManyMock).toHaveBeenCalledTimes(1)
    expect(setKvMock).not.toHaveBeenCalled()
    expect(recordedOutcomes()).toEqual([['resource:list', 'degraded']])
  })

  it('queries directly without locking when the cache read fails', async () => {
    getKvMock.mockRejectedValue(new Error('redis down'))

    const response = await getGameResource(INPUT, ALL_VIEW)

    expect(response).toEqual(EMPTY_RESPONSE)
    expect(acquireKvLockMock).not.toHaveBeenCalled()
    expect(resourceFindManyMock).toHaveBeenCalledTimes(1)
    expect(setKvMock).not.toHaveBeenCalled()
    expect(recordedOutcomes()).toEqual([['resource:list', 'degraded']])
  })
})
