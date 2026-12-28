import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import { galgameSchema } from '~/validations/galgame'
import { getGameByTagSchema } from '~/validations/tag'
import { getGameByCompanySchema } from '~/validations/company'
import { searchSchema } from '~/validations/search'
import {
  DEFAULT_GALGAME_MIN_RATING_COUNT,
  DEFAULT_TAG_COMPANY_MIN_RATING_COUNT,
  GALGAME_SEARCH_SORT_FIELDS,
  GALGAME_SORT_FIELDS,
  GALGAME_SORT_ORDERS,
  MAX_GALGAME_FILTER_VALUES,
  normalizeMinRatingCountInput
} from '~/utils/galgameFilter'

const makeYearString = (length: number) =>
  JSON.stringify(Array.from({ length }, (_, i) => String(1900 + i)))

// 65 个 4 位年份约 455 字符, 未触及 max(1007), 走的是 refine 而非长度上限
const overLimitString = makeYearString(MAX_GALGAME_FILTER_VALUES + 1)

const baseInput = {
  sortField: 'resource_update_time',
  sortOrder: 'desc',
  page: 1,
  limit: 24
}

const firstMessage = (result: z.ZodSafeParseResult<unknown>) =>
  result.success ? '' : result.error.issues[0].message

const searchInput = {
  queryString: JSON.stringify(['测试']),
  limit: 12,
  searchOption: {
    searchInIntroduction: false,
    searchInAlias: false,
    searchInTag: false
  },
  page: 1,
  selectedType: 'all',
  selectedLanguage: 'all',
  selectedPlatform: 'all',
  sortField: 'resource_update_time',
  sortOrder: 'desc',
  selectedYears: ['all'],
  selectedMonths: ['all']
}

// 作品列表的四处入口: extra 覆盖到各自的最小合法输入上
const listEntries: [
  string,
  (extra: Record<string, unknown>) => z.ZodSafeParseResult<unknown>
][] = [
  ['/galgame', (extra) => galgameSchema.safeParse({ ...baseInput, ...extra })],
  [
    '/tag',
    (extra) =>
      getGameByTagSchema.safeParse({ ...baseInput, tagId: 1, ...extra })
  ],
  [
    '/company',
    (extra) =>
      getGameByCompanySchema.safeParse({
        ...baseInput,
        companyId: 1,
        ...extra
      })
  ],
  ['/search', (extra) => searchSchema.safeParse({ ...searchInput, ...extra })]
]

describe('galgameSchema 年份 / 月份元素数上限', () => {
  it('满额上限通过校验', () => {
    const result = galgameSchema.safeParse({
      ...baseInput,
      yearString: makeYearString(MAX_GALGAME_FILTER_VALUES)
    })
    expect(result.success).toBe(true)
  })

  it('年份超上限时硬拒且文案对齐 /api/search', () => {
    const result = galgameSchema.safeParse({
      ...baseInput,
      yearString: overLimitString
    })
    expect(result.success).toBe(false)
    expect(firstMessage(result)).toBe('您最多选择 64 组年份')
  })

  it('月份超上限时硬拒且文案正确', () => {
    const result = galgameSchema.safeParse({
      ...baseInput,
      monthString: overLimitString
    })
    expect(result.success).toBe(false)
    expect(firstMessage(result)).toBe('您最多选择 64 组月份')
  })

  it('畸形 JSON 仍放行, 由 parseGalgameFilterArray 回落容错', () => {
    const result = galgameSchema.safeParse({
      ...baseInput,
      yearString: '[broken'
    })
    expect(result.success).toBe(true)
  })
})

// tag / company 列表 schema 经 pick 继承字段级 refine, 防 pick 结构改动丢失硬拒
describe('getGameByTagSchema / getGameByCompanySchema 继承越界硬拒', () => {
  it('tag 端点年份超上限时硬拒', () => {
    const result = getGameByTagSchema.safeParse({
      ...baseInput,
      tagId: 1,
      yearString: overLimitString
    })
    expect(result.success).toBe(false)
    expect(firstMessage(result)).toBe('您最多选择 64 组年份')
  })

  it('company 端点年份超上限时硬拒', () => {
    const result = getGameByCompanySchema.safeParse({
      ...baseInput,
      companyId: 1,
      yearString: overLimitString
    })
    expect(result.success).toBe(false)
    expect(firstMessage(result)).toBe('您最多选择 64 组年份')
  })
})

// 列表接口原样收外部参数、不回落坏值, schema 是唯一裁决点:
// 小数页码若放行会以非整数 skip 打到 Prisma 抛 500, 必须在此硬拒
describe('galgameSchema 数字参数硬拒', () => {
  it('小数 / NaN / 越界页码硬拒', () => {
    expect(galgameSchema.safeParse({ ...baseInput, page: 5.3 }).success).toBe(
      false
    )
    expect(galgameSchema.safeParse({ ...baseInput, page: NaN }).success).toBe(
      false
    )
    expect(galgameSchema.safeParse({ ...baseInput, page: 1e30 }).success).toBe(
      false
    )
  })

  // 小数 limit 会让 Meilisearch 以 invalid_search_hits_per_page 拒绝 (400)
  it('小数 limit 硬拒, tag / company 的 schema 一并继承', () => {
    expect(galgameSchema.safeParse({ ...baseInput, limit: 1.5 }).success).toBe(
      false
    )
    expect(
      getGameByTagSchema.safeParse({ ...baseInput, tagId: 1, limit: 1.5 })
        .success
    ).toBe(false)
    expect(
      getGameByCompanySchema.safeParse({
        ...baseInput,
        companyId: 1,
        limit: 1.5
      }).success
    ).toBe(false)
  })

  it('小数 minRatingCount 硬拒', () => {
    expect(
      galgameSchema.safeParse({ ...baseInput, minRatingCount: 5.5 }).success
    ).toBe(false)
    expect(
      getGameByTagSchema.safeParse({
        ...baseInput,
        tagId: 1,
        minRatingCount: 5.5
      }).success
    ).toBe(false)
  })
})

describe('sortField 发售时间排序', () => {
  it('galgame / tag / company 端点接受 released', () => {
    const input = { ...baseInput, sortField: 'released' }
    expect(galgameSchema.safeParse(input).success).toBe(true)
    expect(getGameByTagSchema.safeParse({ ...input, tagId: 1 }).success).toBe(
      true
    )
    expect(
      getGameByCompanySchema.safeParse({ ...input, companyId: 1 }).success
    ).toBe(true)
  })
})

// 「最低评分人数」落进 Int 比较: 四处入口一致拒小数与越界, 文案是中文 (P29-02 的服务端一侧;
// 原先 /search 放行小数, 另外三处回出 zod 的英文默认消息)
describe('minRatingCount 必须是 0～999999 的整数', () => {
  it.each([
    [
      '/search',
      (v: unknown) =>
        searchSchema.safeParse({ ...searchInput, minRatingCount: v })
    ],
    [
      '/galgame',
      (v: unknown) =>
        galgameSchema.safeParse({ ...baseInput, minRatingCount: v })
    ],
    [
      '/tag',
      (v: unknown) =>
        getGameByTagSchema.safeParse({
          ...baseInput,
          tagId: 1,
          minRatingCount: v
        })
    ],
    [
      '/company',
      (v: unknown) =>
        getGameByCompanySchema.safeParse({
          ...baseInput,
          companyId: 1,
          minRatingCount: v
        })
    ]
  ])('%s', (_, parse) => {
    for (const value of [1.5, '2.5', 1000000, -1]) {
      expect(firstMessage(parse(value))).toBe(
        '最低评分人数须为 0～999999 的整数'
      )
    }
    const ok = parse('10')
    expect(
      ok.success && (ok.data as { minRatingCount: number }).minRatingCount
    ).toBe(10)
  })
})

// 不传时的默认值: /galgame 与 /search 取 10, /tag 与 /company 取 0 (刻意的产品差异)
it.each([
  ['/galgame', DEFAULT_GALGAME_MIN_RATING_COUNT],
  ['/tag', DEFAULT_TAG_COMPANY_MIN_RATING_COUNT],
  ['/company', DEFAULT_TAG_COMPANY_MIN_RATING_COUNT],
  ['/search', DEFAULT_GALGAME_MIN_RATING_COUNT]
])('%s 的 minRatingCount 默认值', (name, expected) => {
  const parse = listEntries.find(([entry]) => entry === name)![1]
  const result = parse({})
  expect(
    result.success && (result.data as { minRatingCount: number }).minRatingCount
  ).toBe(expected)
})

// 排序字段与方向只从 utils/galgameFilter.ts 的数组派生: 四处入口收的集合与各自的排序下拉
// 一致 (原先 /search 的那份漏过 rating, 下拉里的「评分」被拒收 73 天), 坏值回中文文案
describe('sortField / sortOrder 的取值只来自 utils/galgameFilter.ts 的数组', () => {
  it('schema 的选项就是下拉用的数组, /search 只比共用的多一项「相关度」', () => {
    expect(galgameSchema.shape.sortField.options).toEqual(GALGAME_SORT_FIELDS)
    expect(searchSchema.shape.sortField.options).toEqual(
      GALGAME_SEARCH_SORT_FIELDS
    )
    expect(GALGAME_SEARCH_SORT_FIELDS).toEqual([
      'relevance',
      ...GALGAME_SORT_FIELDS
    ])
    expect(galgameSchema.shape.sortOrder.options).toEqual(GALGAME_SORT_ORDERS)
    expect(searchSchema.shape.sortOrder.options).toEqual(GALGAME_SORT_ORDERS)
  })

  it.each(listEntries)('%s 接受每个排序字段与方向', (_, parse) => {
    for (const sortField of GALGAME_SORT_FIELDS) {
      for (const sortOrder of GALGAME_SORT_ORDERS) {
        expect(parse({ sortField, sortOrder }).success).toBe(true)
      }
    }
  })

  // 另外三处没有关键词, 收下它也没有相关度可排
  it.each(listEntries)(
    '%s 收不收「相关度」: 只有 /search 收',
    (name, parse) => {
      expect(parse({ sortField: 'relevance' }).success).toBe(name === '/search')
    }
  )

  it.each(listEntries)('%s 拒收数组之外的值, 文案是中文', (_, parse) => {
    expect(firstMessage(parse({ sortField: 'unknown' }))).toBe(
      '请选择我们支持的排序方式'
    )
    expect(firstMessage(parse({ sortOrder: 'up' }))).toBe(
      '请选择我们支持的排序方向'
    )
  })
})

// 输入框归一化之后的值四处入口都收得下: 控件与 schema 共用一个上限 (P29-02)
it.each(listEntries)('%s 收得下输入框归一化后的每个值', (_, parse) => {
  for (const raw of ['', '2.5', '-3', '1e3', '1000000', 'Infinity']) {
    const minRatingCount = normalizeMinRatingCountInput(raw)
    expect(minRatingCount).not.toBeNull()
    expect(parse({ sortField: 'rating', minRatingCount }).success).toBe(true)
  }
})
