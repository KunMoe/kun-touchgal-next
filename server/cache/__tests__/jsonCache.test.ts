import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  getKvMock,
  setKvMock,
  setKvIfAbsentMock,
  delKvMock,
  acquireKvLockMock,
  releaseKvLockMock,
  recordOutcomeMock,
  kunLogMock
} = vi.hoisted(() => ({
  getKvMock: vi.fn(),
  setKvMock: vi.fn(),
  setKvIfAbsentMock: vi.fn(),
  delKvMock: vi.fn(),
  acquireKvLockMock: vi.fn(),
  releaseKvLockMock: vi.fn(),
  recordOutcomeMock: vi.fn(),
  kunLogMock: vi.fn()
}))

vi.mock('~/lib/redis', () => ({
  getKv: getKvMock,
  setKv: setKvMock,
  setKvIfAbsent: setKvIfAbsentMock,
  delKv: delKvMock,
  acquireKvLock: acquireKvLockMock,
  releaseKvLock: releaseKvLockMock
}))

vi.mock('~/server/cache/stats', () => ({
  kunRecordCacheOutcome: recordOutcomeMock
}))

vi.mock('~/lib/log.server', () => ({ kunLog: kunLogMock }))

import { createKunJsonCache } from '~/server/cache/jsonCache'

interface Page {
  items: number[]
}

const KEY = 'test:list:abc'
const TTL = 60
const CACHED: Page = { items: [1] }
const LOADED: Page = { items: [2] }

const plain = createKunJsonCache<Page>({
  namespace: 'resource:list',
  ttlSeconds: TTL,
  singleflight: false
})
const flighted = createKunJsonCache<Page>({
  namespace: 'resource:list',
  ttlSeconds: TTL,
  singleflight: true
})

const load = vi.fn<() => Promise<Page>>()

const outcomes = () =>
  recordOutcomeMock.mock.calls.map((call) => [call[0], call[1]])

const redisTouched = () =>
  [getKvMock, setKvMock, setKvIfAbsentMock, delKvMock, acquireKvLockMock].some(
    (mock) => mock.mock.calls.length > 0
  )

beforeEach(() => {
  vi.resetAllMocks()
  load.mockResolvedValue(LOADED)
  setKvMock.mockResolvedValue(undefined)
  setKvIfAbsentMock.mockResolvedValue(true)
  delKvMock.mockResolvedValue(undefined)
  releaseKvLockMock.mockResolvedValue(undefined)
})

describe('createKunJsonCache: 准入与键', () => {
  it('bypass: 直连回源, 不碰 Redis, 记 direct', async () => {
    expect(await flighted.bypass(load)).toEqual(LOADED)

    expect(redisTouched()).toBe(false)
    expect(outcomes()).toEqual([['resource:list', 'direct']])
  })

  it('key 为 null (版本读故障): 不读不写, 直连回源, 记 degraded', async () => {
    expect(await flighted.getOrLoad(null, load)).toEqual(LOADED)

    expect(load).toHaveBeenCalledTimes(1)
    expect(redisTouched()).toBe(false)
    expect(outcomes()).toEqual([['resource:list', 'degraded']])
  })

  it('键可以是 Promise: 等它算完再读', async () => {
    getKvMock.mockResolvedValue(JSON.stringify(CACHED))

    expect(await plain.getOrLoad(Promise.resolve(KEY), load)).toEqual(CACHED)
    expect(getKvMock).toHaveBeenCalledWith(KEY)

    expect(await plain.getOrLoad(Promise.resolve(null), load)).toEqual(LOADED)
    expect(getKvMock).toHaveBeenCalledTimes(1)
  })
})

describe('createKunJsonCache: 读', () => {
  it('命中: 返回解析后的值, 不回源, 记 hit', async () => {
    getKvMock.mockResolvedValue(JSON.stringify(CACHED))

    expect(await flighted.getOrLoad(KEY, load)).toEqual(CACHED)

    expect(load).not.toHaveBeenCalled()
    expect(acquireKvLockMock).not.toHaveBeenCalled()
    expect(outcomes()).toEqual([['resource:list', 'hit']])
  })

  it('GET 故障: 直连回源, 不写也不进单飞, 记 degraded', async () => {
    getKvMock.mockRejectedValue(new Error('down'))

    expect(await flighted.getOrLoad(KEY, load)).toEqual(LOADED)

    expect(acquireKvLockMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
    expect(setKvIfAbsentMock).not.toHaveBeenCalled()
    expect(outcomes()).toEqual([['resource:list', 'degraded']])
    expect(kunLogMock).toHaveBeenCalledWith(
      'cache.degraded',
      { ns: 'resource:list', op: 'read', key: KEY },
      expect.any(Error)
    )
  })

  it('解析失败: 先删坏值, 再按未命中回源并写回', async () => {
    getKvMock.mockResolvedValue('{not json')

    expect(await plain.getOrLoad(KEY, load)).toEqual(LOADED)

    expect(delKvMock).toHaveBeenCalledWith(KEY)
    expect(delKvMock.mock.invocationCallOrder[0]).toBeLessThan(
      load.mock.invocationCallOrder[0]
    )
    expect(setKvMock).toHaveBeenCalledWith(KEY, JSON.stringify(LOADED), TTL)
    expect(outcomes()).toEqual([['resource:list', 'miss']])
  })

  it('删坏值失败也不上抛', async () => {
    getKvMock.mockResolvedValue('{not json')
    delKvMock.mockRejectedValue(new Error('down'))

    await expect(plain.getOrLoad(KEY, load)).resolves.toEqual(LOADED)
  })
})

describe('createKunJsonCache: 未命中', () => {
  it('不带单飞: 回源后写入 (SETEX), 不取锁, 记 miss', async () => {
    getKvMock.mockResolvedValue(null)

    expect(await plain.getOrLoad(KEY, load)).toEqual(LOADED)

    expect(acquireKvLockMock).not.toHaveBeenCalled()
    expect(setKvMock).toHaveBeenCalledWith(KEY, JSON.stringify(LOADED), TTL)
    expect(outcomes()).toEqual([['resource:list', 'miss']])
  })

  it('带单飞且拿到锁: 复查仍未命中才回源, 写入后放锁, 记 miss', async () => {
    getKvMock.mockResolvedValue(null)
    acquireKvLockMock.mockResolvedValue('token')

    expect(await flighted.getOrLoad(KEY, load)).toEqual(LOADED)

    expect(acquireKvLockMock).toHaveBeenCalledWith(`${KEY}:lock`, 10)
    expect(getKvMock).toHaveBeenCalledTimes(2)
    expect(load).toHaveBeenCalledTimes(1)
    expect(setKvMock).toHaveBeenCalledWith(KEY, JSON.stringify(LOADED), TTL)
    expect(releaseKvLockMock).toHaveBeenCalledWith(`${KEY}:lock`, 'token')
    expect(outcomes()).toEqual([['resource:list', 'miss']])
  })

  it('带单飞而没拿到锁: 等到别人写进去的那一份, 不回源, 记 wait', async () => {
    getKvMock
      .mockResolvedValueOnce(null)
      .mockResolvedValue(JSON.stringify(CACHED))
    acquireKvLockMock.mockResolvedValue(null)

    expect(await flighted.getOrLoad(KEY, load)).toEqual(CACHED)

    expect(load).not.toHaveBeenCalled()
    expect(outcomes()).toEqual([['resource:list', 'wait']])
  })

  it('写失败不上抛, 仍返回回源结果', async () => {
    getKvMock.mockResolvedValue(null)
    setKvMock.mockRejectedValue(new Error('down'))

    await expect(plain.getOrLoad(KEY, load)).resolves.toEqual(LOADED)
    expect(kunLogMock).toHaveBeenCalledWith(
      'cache.degraded',
      { ns: 'resource:list', op: 'write', key: KEY },
      expect.any(Error)
    )
  })

  it('回源抛错原样上抛, 锁照样放掉', async () => {
    getKvMock.mockResolvedValue(null)
    acquireKvLockMock.mockResolvedValue('token')
    load.mockRejectedValue(new Error('db down'))

    await expect(flighted.getOrLoad(KEY, load)).rejects.toThrow('db down')
    expect(releaseKvLockMock).toHaveBeenCalledWith(`${KEY}:lock`, 'token')
    expect(setKvMock).not.toHaveBeenCalled()
  })
})
