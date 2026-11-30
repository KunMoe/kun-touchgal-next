import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getKvMock, getKvsMock, setKvMock, setKvIfAbsentMock, kunLogMock } =
  vi.hoisted(() => ({
    getKvMock: vi.fn(),
    getKvsMock: vi.fn(),
    setKvMock: vi.fn(),
    setKvIfAbsentMock: vi.fn(),
    kunLogMock: vi.fn()
  }))

vi.mock('~/lib/redis', () => ({
  getKv: getKvMock,
  getKvs: getKvsMock,
  setKv: setKvMock,
  setKvIfAbsent: setKvIfAbsentMock
}))

vi.mock('~/lib/log.server', () => ({ kunLog: kunLogMock }))

import {
  bumpKunVersions,
  KUN_PERSISTENT_VERSION,
  kunExpiringVersion,
  kunVersionBumpKv,
  kunVersionScope,
  persistentVersionOf,
  readKunVersion,
  readKunVersions
} from '~/server/cache/versionScope'

const TTL = 24 * 60 * 60
const persistent = kunVersionScope('p:version', KUN_PERSISTENT_VERSION)
const otherPersistent = kunVersionScope('q:version', KUN_PERSISTENT_VERSION)
const expiring = kunVersionScope('e:version', kunExpiringVersion(TTL), 10)

// 按键存取的假 Redis: SET NX 只在键不存在时写入
const installKvStore = () => {
  const store = new Map<string, string>()
  getKvMock.mockImplementation(async (key: string) => store.get(key) ?? null)
  getKvsMock.mockImplementation(async (keys: string[]) =>
    keys.map((key) => store.get(key) ?? null)
  )
  setKvMock.mockImplementation(async (key: string, value: string) => {
    store.set(key, value)
  })
  setKvIfAbsentMock.mockImplementation(async (key: string, value: string) => {
    if (store.has(key)) {
      return false
    }
    store.set(key, value)
    return true
  })
  return store
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('readKunVersion(s): persistent', () => {
  it('缺失回落 "0", 存在则取存值, 不铸造', async () => {
    getKvMock.mockResolvedValueOnce(null).mockResolvedValueOnce('v1')

    expect(await readKunVersion(persistent)).toBe('0')
    expect(await readKunVersion(persistent)).toBe('v1')
    expect(setKvIfAbsentMock).not.toHaveBeenCalled()
  })

  it('单数读法一条 GET; 复数读法一次 MGET, 组里只有一个也是 MGET', async () => {
    getKvMock.mockResolvedValue('v1')
    getKvsMock.mockResolvedValue(['a', null])

    await readKunVersion(persistent)
    expect(getKvMock).toHaveBeenCalledWith('p:version')
    expect(getKvsMock).not.toHaveBeenCalled()

    expect(await readKunVersions([persistent, otherPersistent])).toEqual([
      'a',
      '0'
    ])
    expect(getKvsMock).toHaveBeenCalledTimes(1)
    expect(getKvsMock).toHaveBeenCalledWith(['p:version', 'q:version'])

    getKvsMock.mockResolvedValue([null])
    expect(await readKunVersions([persistent])).toEqual(['0'])
    expect(getKvsMock).toHaveBeenLastCalledWith(['p:version'])
    expect(getKvMock).toHaveBeenCalledTimes(1)
  })
})

describe('readKunVersion(s): expiring', () => {
  it('存在则取存值, 不铸造', async () => {
    getKvMock.mockResolvedValue('v1')

    expect(await readKunVersion(expiring)).toBe('v1')
    expect(setKvIfAbsentMock).not.toHaveBeenCalled()
  })

  it('缺失时以 SET NX EX 铸造随机新命名空间, 不回落 "0"', async () => {
    getKvMock.mockResolvedValue(null)
    setKvIfAbsentMock.mockResolvedValue(true)

    const version = await readKunVersion(expiring)

    expect(version).not.toBe('0')
    expect(setKvIfAbsentMock).toHaveBeenCalledWith('e:version:10', version, TTL)
  })

  it('NX 落败重读采信胜者', async () => {
    getKvMock.mockResolvedValueOnce(null).mockResolvedValueOnce('winner')
    setKvIfAbsentMock.mockResolvedValue(false)

    expect(await readKunVersion(expiring)).toBe('winner')
  })

  it('NX 落败而重读仍缺失 (胜者随即被驱逐) 时用本地铸造的值', async () => {
    getKvMock.mockResolvedValue(null)
    setKvIfAbsentMock.mockResolvedValue(false)

    const version = await readKunVersion(expiring)

    expect(version).not.toBe('0')
    expect(version).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('两个读者并发撞上缺失: 只有一个铸造成功, 两者拿到同一个版本', async () => {
    installKvStore()

    const [first, second] = await Promise.all([
      readKunVersion(expiring),
      readKunVersion(expiring)
    ])

    expect(first).not.toBeNull()
    expect(first).toBe(second)
    expect(setKvIfAbsentMock).toHaveBeenCalledTimes(2)
  })

  // 资源详情版本键的核心回归 (原 detail-cache-version.test.ts): 失效之后版本键被驱逐,
  // 读者不得映射回失效前仍存活的旧命名空间, 也不撞回失效写下的那一个
  it('失效后版本键被驱逐: 新版本与驱逐前出现过的版本都不同', async () => {
    const store = installKvStore()

    const before = await readKunVersion(expiring)
    await bumpKunVersions([expiring])
    const bumped = store.get('e:version:10')
    store.delete('e:version:10')
    const after = await readKunVersion(expiring)

    expect(after).not.toBe(before)
    expect(after).not.toBe(bumped)
    expect(after).not.toBe('0')
  })
})

describe('readKunVersion(s): 故障', () => {
  it.each([
    {
      name: 'GET',
      fail: () => getKvMock.mockRejectedValue(new Error('down')),
      read: () => readKunVersion(persistent)
    },
    {
      name: 'MGET',
      fail: () => getKvsMock.mockRejectedValue(new Error('down')),
      read: () => readKunVersions([persistent, otherPersistent])
    },
    {
      name: '铸造',
      fail: () => {
        getKvMock.mockResolvedValue(null)
        setKvIfAbsentMock.mockRejectedValue(new Error('down'))
      },
      read: () => readKunVersion(expiring)
    }
  ])(
    '$name 失败返回 null (本次不进共享缓存), 记一条日志',
    async ({ fail, read }) => {
      fail()

      expect(await read()).toBeNull()
      expect(kunLogMock).toHaveBeenCalledWith(
        'cache.degraded',
        expect.objectContaining({ op: 'read' }),
        new Error('down')
      )
    }
  )
})

describe('bumpKunVersions', () => {
  it('写随机新版本: persistent 不带 TTL, expiring 带 EX', async () => {
    setKvMock.mockResolvedValue(undefined)

    await bumpKunVersions([persistent, expiring])

    expect(setKvMock).toHaveBeenCalledTimes(2)
    expect(setKvMock.mock.calls[0]).toEqual(['p:version', expect.any(String)])
    expect(setKvMock.mock.calls[1]).toEqual([
      'e:version:10',
      expect.any(String),
      TTL
    ])
    expect(setKvMock.mock.calls[0][1]).not.toBe(setKvMock.mock.calls[1][1])
  })

  it('写失败不上抛, 记 cache.invalidate_failed', async () => {
    setKvMock.mockRejectedValue(new Error('down'))

    await expect(bumpKunVersions([persistent])).resolves.toBeUndefined()
    expect(kunLogMock).toHaveBeenCalledWith(
      'cache.invalidate_failed',
      { ns: 'p:version', op: 'bump', key: 'p:version' },
      expect.any(Error)
    )
  })

  it('一个作用域失败不影响另一个', async () => {
    setKvMock
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(undefined)

    await bumpKunVersions([persistent, otherPersistent])

    expect(setKvMock).toHaveBeenCalledTimes(2)
  })
})

describe('kunVersionScope', () => {
  it('分片键是 family:分片号, 不分片的键就是 family', () => {
    expect(expiring.key).toBe('e:version:10')
    expect(expiring.family).toBe('e:version')
    expect(persistent.key).toBe('p:version')
  })

  // 日志按 ns 节流: 拿带 uid / patchId 的键当 ns 等于不节流, 全拿一个常量又会让各缓存挤在一个桶里
  it('故障日志的 ns 取 family, 不取带分片号的键', async () => {
    getKvMock.mockRejectedValue(new Error('down'))
    setKvMock.mockRejectedValue(new Error('down'))
    const shard = (id: number) =>
      kunVersionScope('s:version', KUN_PERSISTENT_VERSION, id)

    await readKunVersion(shard(1))
    await bumpKunVersions([shard(2)])
    getKvsMock.mockRejectedValue(new Error('down'))
    await readKunVersions([persistent, otherPersistent])

    expect(kunLogMock.mock.calls.map((call) => [call[0], call[1]])).toEqual([
      ['cache.degraded', { ns: 's:version', op: 'read', key: 's:version:1' }],
      [
        'cache.invalidate_failed',
        { ns: 's:version', op: 'bump', key: 's:version:2' }
      ],
      [
        'cache.degraded',
        {
          ns: 'p:version,q:version',
          op: 'read',
          key: 'p:version,q:version'
        }
      ]
    ])
  })
})

describe('kunVersionBumpKv / persistentVersionOf', () => {
  it('ttlSeconds 随策略: persistent 没有这个字段, expiring 带 TTL', () => {
    expect(kunVersionBumpKv(persistent)).toEqual({
      key: 'p:version',
      value: expect.any(String)
    })
    expect('ttlSeconds' in kunVersionBumpKv(persistent)).toBe(false)
    expect(kunVersionBumpKv(expiring)).toEqual({
      key: 'e:version:10',
      value: expect.any(String),
      ttlSeconds: TTL
    })
  })

  it('persistentVersionOf 与 readKunVersion 的回落一致', () => {
    expect(persistentVersionOf(persistent, null)).toBe('0')
    expect(persistentVersionOf(persistent, 'v1')).toBe('v1')
  })
})
