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

import {
  getGalgameListCacheKey,
  withGalgameListCache
} from '~/app/api/utils/galgameListCache'
import { canonicalizeGalgameDateQuery } from '~/server/galgame/galgameQuery'
import { toPublicListView } from '~/server/viewer/patchVisibility'
import { GALGAME_SORT_FIELDS, GALGAME_SORT_ORDERS } from '~/utils/galgameFilter'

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

// 键本身的性质, 与这个查询进不进共享缓存无关
const keyOf = (years: string[], months: string[]) =>
  getGalgameListCacheKey(
    { cacheKeyPrefix: 'galgame:list', input: INPUT, years, months },
    'sfw:'
  )

const EMPTY = { galgames: [], total: 0 }

// 经准入走一遍, 返回读过的键; 没进共享缓存时是空数组
const readKeysOf = async ({
  years = ['all'],
  months = ['all'],
  ...input
}: Partial<typeof INPUT> & { years?: string[]; months?: string[] } = {}) => {
  readKeys.length = 0
  const query = vi.fn(async () => EMPTY)
  await withGalgameListCache({
    cacheKeyPrefix: 'galgame:list',
    input: { ...INPUT, ...input },
    years,
    months,
    view: SFW_VIEW,
    query
  })
  expect(query).toHaveBeenCalledTimes(readKeys.length === 0 ? 1 : 0)
  return [...readKeys]
}

beforeEach(() => {
  readKeys.length = 0
})

describe('进共享缓存的查询 (P03-03)', () => {
  it('界面的默认查询进缓存, 两个默认的评分人数都算', async () => {
    expect(await readKeysOf()).toEqual(['galgame:list:91942a430dddc404'])
    expect(await readKeysOf({ minRatingCount: 0 })).toHaveLength(1)
    expect(await readKeysOf({ sortField: 'rating' })).toHaveLength(1)
    expect(await readKeysOf({ page: 10 })).toHaveLength(1)
  })

  it('年份含 all 时带随机串仍是默认查询, 读的是同一个键', async () => {
    const base = await readKeysOf()

    expect(await readKeysOf({ years: ['all', 'nonce-1'] })).toEqual(base)
    expect(
      await readKeysOf({ years: ['nonce-2', 'all'], months: ['nonce-3'] })
    ).toEqual(base)
  })

  it.each([
    ['随机年份', { years: ['nonce-1'] }],
    ['合法年份', { years: ['2024'] }],
    ['年份加随机月份', { years: ['2024'], months: ['nonce-1'] }],
    ['未发售', { years: ['future'] }],
    ['类型', { selectedType: 'game' }],
    ['语言', { selectedLanguage: 'ja' }],
    ['平台', { selectedPlatform: 'windows' }],
    ['第 11 页', { page: 11 }],
    ['最大页码', { page: 9999999 }],
    ['非界面的每页条数', { limit: 23 }],
    ['自填的评分人数', { minRatingCount: 9 }]
  ])('%s 直连回源, 不碰 Redis', async (_name, query) => {
    expect(await readKeysOf(query)).toEqual([])
  })

  it('一个视角下的键数以 排序 14 × 前 10 页 × 评分人数 2 为上界', async () => {
    const keys = new Set<string>()
    for (const sortField of GALGAME_SORT_FIELDS) {
      for (const sortOrder of GALGAME_SORT_ORDERS) {
        for (let page = 1; page <= 20; page++) {
          for (let minRatingCount = 0; minRatingCount <= 20; minRatingCount++) {
            for (const limit of [1, 12, 23, 24]) {
              const read = await readKeysOf({
                sortField,
                sortOrder,
                page,
                limit,
                minRatingCount
              })
              read.forEach((key) => keys.add(key))
            }
          }
        }
      }
    }

    expect(keys.size).toBe(14 * 10 * 2)
  })
})

describe('galgame 列表键的年月段', () => {
  // 与改动前的键逐字节相同: sha1('all|all|all|resource_update_time|desc|1|24|10|all|all|sfw:'),
  // 同一个值由 app/api/galgame/__tests__/viewer-matrix.test.ts 钉住。默认列表上线不冷启动
  it('不筛的输入沿用改动前默认列表的键', () => {
    expect(keyOf(['all'], ['all'])).toBe('galgame:list:91942a430dddc404')
  })

  it('年份含 all 时其余年月不进键 (P03-03: 随机串铸不出新键)', () => {
    const base = keyOf(['all'], ['all'])

    expect(keyOf(['all', 'nonce-1'], ['all'])).toBe(base)
    expect(keyOf(['nonce-2', 'all'], ['nonce-3'])).toBe(base)
    expect(keyOf([], ['01'])).toBe(base)
  })

  it('顺序、重复与没有具体年份时的月份不进键', () => {
    const base = keyOf(['2021', 'future', '2020'], ['02', '01'])

    expect(keyOf(['2020', '2021', '2020', 'future'], ['01', '02'])).toBe(base)
    expect(keyOf(['future'], ['01'])).toBe(keyOf(['future', 'future'], ['all']))
    expect(keyOf(['2020'], ['01', 'all'])).toBe(keyOf(['2020'], ['all']))
  })

  it('值里带逗号或竖线也拼不出别的输入的键', () => {
    expect(keyOf(['2020,2021'], ['all'])).not.toBe(
      keyOf(['2020', '2021'], ['all'])
    )
    expect(keyOf(['2020'], ['01,02'])).not.toBe(keyOf(['2020'], ['01', '02']))
    expect(keyOf(['2020|all'], ['all'])).not.toBe(keyOf(['2020'], ['all']))
  })

  // 规范形相同 ⇔ 键相同: 前一半保证语义相同的请求共用缓存, 后一半保证语义不同的请求
  // 不会读到对方的缓存
  it('随机输入: 规范形相同当且仅当键相同', () => {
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
      keys.push(keyOf(years, months))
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
