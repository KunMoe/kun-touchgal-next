import { isDeepStrictEqual } from 'node:util'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { readKeys } = vi.hoisted(() => ({ readKeys: [] as string[] }))

// 每次读都命中: 只记下读的是哪个键
vi.mock('~/lib/redis', () => ({
  getKv: vi.fn(async (key: string) => {
    readKeys.push(key)
    return '{"galgames":[],"total":0}'
  })
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))
vi.mock('~/server/cache/stats', () => ({ kunRecordCacheOutcome: vi.fn() }))

import { withGalgameListCache } from '~/app/api/utils/galgameListCache'
import { canonicalizeGalgameDateQuery } from '~/server/galgame/galgameQuery'
import { toPublicListView } from '~/server/viewer/patchVisibility'

const SFW_VIEW = toPublicListView({ contentLimit: 'sfw', blockedTagIds: [] })
const INPUT = {
  selectedType: 'all',
  selectedLanguage: 'all',
  selectedPlatform: 'all',
  sortField: 'resource_update_time',
  sortOrder: 'desc',
  page: 1,
  limit: 24,
  minRatingCount: 10
}

const keyOf = async (years: string[], months: string[]) => {
  readKeys.length = 0
  await withGalgameListCache({
    cacheKeyPrefix: 'galgame:list',
    input: INPUT,
    years,
    months,
    view: SFW_VIEW,
    query: () => Promise.reject(new Error('should hit the cache'))
  })
  expect(readKeys).toHaveLength(1)
  return readKeys[0]
}

beforeEach(() => {
  readKeys.length = 0
})

describe('galgame 列表键的年月段', () => {
  // 与改动前的键逐字节相同: sha1('all|all|all|resource_update_time|desc|1|24|10|all|all|sfw:'),
  // 同一个值由 app/api/galgame/__tests__/viewer-matrix.test.ts 钉住。默认列表上线不冷启动
  it('不筛的输入沿用改动前默认列表的键', async () => {
    expect(await keyOf(['all'], ['all'])).toBe('galgame:list:91942a430dddc404')
  })

  it('年份含 all 时其余年月不进键 (P03-03: 随机串铸不出新键)', async () => {
    const base = await keyOf(['all'], ['all'])

    expect(await keyOf(['all', 'nonce-1'], ['all'])).toBe(base)
    expect(await keyOf(['nonce-2', 'all'], ['nonce-3'])).toBe(base)
    expect(await keyOf([], ['01'])).toBe(base)
  })

  it('顺序、重复与没有具体年份时的月份不进键', async () => {
    const base = await keyOf(['2021', 'future', '2020'], ['02', '01'])

    expect(await keyOf(['2020', '2021', '2020', 'future'], ['01', '02'])).toBe(
      base
    )
    expect(await keyOf(['future'], ['01'])).toBe(
      await keyOf(['future', 'future'], ['all'])
    )
    expect(await keyOf(['2020'], ['01', 'all'])).toBe(
      await keyOf(['2020'], ['all'])
    )
  })

  it('值里带逗号或竖线也拼不出别的输入的键', async () => {
    expect(await keyOf(['2020,2021'], ['all'])).not.toBe(
      await keyOf(['2020', '2021'], ['all'])
    )
    expect(await keyOf(['2020'], ['01,02'])).not.toBe(
      await keyOf(['2020'], ['01', '02'])
    )
    expect(await keyOf(['2020|all'], ['all'])).not.toBe(
      await keyOf(['2020'], ['all'])
    )
  })

  // 规范形相同 ⇔ 键相同: 前一半保证语义相同的请求共用缓存, 后一半保证语义不同的请求
  // 不会读到对方的缓存
  it('随机输入: 规范形相同当且仅当键相同', async () => {
    let seed = 0x5757
    const next = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed / 0x80000000
    }
    const pick = <T>(pool: readonly T[]) =>
      pool[Math.floor(next() * pool.length)]
    const YEARS = [
      'all',
      'future',
      'unknown',
      '2020',
      '2021',
      '2020,2021',
      'x|y'
    ]
    const MONTHS = ['all', '01', '02', '01,02', 'x|y']
    const draw = (pool: readonly string[]) =>
      Array.from({ length: Math.floor(next() * 4) }, () => pick(pool))

    const inputs = Array.from({ length: 200 }, () => ({
      years: draw(YEARS),
      months: [pick(MONTHS), ...draw(MONTHS)]
    }))
    const keys = []
    for (const { years, months } of inputs) {
      keys.push(await keyOf(years, months))
    }

    let samePairs = 0
    for (let i = 0; i < inputs.length; i++) {
      for (let j = i + 1; j < inputs.length; j++) {
        const sameQuery = isDeepStrictEqual(
          canonicalizeGalgameDateQuery(inputs[i].years, inputs[i].months),
          canonicalizeGalgameDateQuery(inputs[j].years, inputs[j].months)
        )
        samePairs += sameQuery ? 1 : 0
        expect(keys[i] === keys[j]).toBe(sameQuery)
      }
    }
    // 防空转: 规范形相同的对要足够多, 前一半才真被检验到
    expect(samePairs).toBeGreaterThan(500)
  })
})
