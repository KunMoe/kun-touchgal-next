import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'
import type { searchSchema } from '~/validations/search'
import type { SearchSuggestionType } from '~/types/api/search'

const {
  isMeiliEnabledMock,
  queryGalgameIdsMock,
  resolveTagIdsMock,
  resolveCompanyIdsMock,
  gameFindManyMock,
  gameCountMock
} = vi.hoisted(() => ({
  isMeiliEnabledMock: vi.fn(),
  queryGalgameIdsMock: vi.fn(),
  resolveTagIdsMock: vi.fn(),
  resolveCompanyIdsMock: vi.fn(),
  gameFindManyMock: vi.fn(),
  gameCountMock: vi.fn()
}))

vi.mock('~/lib/meilisearch', () => ({
  isMeiliEnabled: isMeiliEnabledMock
}))
vi.mock('~/server/search/query', () => ({
  queryGalgameIds: queryGalgameIdsMock
}))
vi.mock('~/server/search/resolve', () => ({
  resolveTagIdsByNames: resolveTagIdsMock,
  resolveCompanyIdsByNames: resolveCompanyIdsMock
}))
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { all: gameFindManyMock, count: gameCountMock }
  })
)
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { searchGalgames, toKeywordSearchSpec } from '~/server/galgame/search'
import { MeiliBadRequestError } from '~/server/search/failure'
import { GalgameCardSelectField } from '~/constants/api/select'
import { kunModels } from '~/prisma/builder'
import { shapeOf } from '~/prisma/__tests__/support/queryShape'
import { meiliApiError, meiliDown } from '~/server/search/__tests__/meiliErrors'
import { cardRow } from './cardRow'

const INPUT: z.infer<typeof searchSchema> = {
  queryString: '[]',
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
  selectedMonths: ['all'],
  minRatingCount: 10
}

const keyword = (
  name: string,
  mode: SearchSuggestionType['mode'] = 'include'
): SearchSuggestionType => ({ type: 'keyword', mode, name })

const SFW = { contentLimit: 'sfw', blockedTagIds: [] } as const
const SFW_BLOCK = { contentLimit: 'sfw', blockedTagIds: [7, 8] } as const
const SFW_BLOCK_WHERE = {
  content_limit: 'sfw',
  tag: { none: { tag_id: { in: [7, 8] } } }
}

describe('toKeywordSearchSpec', () => {
  it('建议项按 include / exclude 与类型分组, 标签与会社只留 id 和名称', () => {
    const spec = toKeywordSearchSpec(INPUT, [
      keyword('kun'),
      keyword('moe', 'exclude'),
      { type: 'tag', mode: 'include', id: 3, name: '纯爱' },
      { type: 'tag', mode: 'exclude', name: '猎奇' },
      { type: 'company', mode: 'include', name: 'Key' },
      { type: 'company', mode: 'exclude', id: 9, name: 'Yuzusoft' }
    ])

    expect(spec.include).toEqual({
      keywords: ['kun'],
      tags: [{ id: 3, name: '纯爱' }],
      companies: [{ id: undefined, name: 'Key' }]
    })
    expect(spec.exclude).toEqual({
      keywords: ['moe'],
      tags: [{ id: undefined, name: '猎奇' }],
      companies: [{ id: 9, name: 'Yuzusoft' }]
    })
  })

  it('关键词去掉首尾空白, 去掉之后为空的丢弃; 标签与会社名称不动', () => {
    const spec = toKeywordSearchSpec(INPUT, [
      keyword('  kun  '),
      keyword('   '),
      keyword(' moe ', 'exclude'),
      keyword('', 'exclude'),
      { type: 'tag', mode: 'include', name: ' 纯爱 ' }
    ])

    expect(spec.include.keywords).toEqual(['kun'])
    expect(spec.exclude.keywords).toEqual(['moe'])
    expect(spec.include.tags).toEqual([{ id: undefined, name: ' 纯爱 ' }])
  })

  it('评分人数门槛只在按评分排序时带上', () => {
    expect(toKeywordSearchSpec(INPUT, []).filter.minRatingCount).toBe(0)
    expect(
      toKeywordSearchSpec({ ...INPUT, sortField: 'rating' }, []).filter
        .minRatingCount
    ).toBe(10)
  })

  it('筛选、检索选项、排序与分页逐项带上', () => {
    const spec = toKeywordSearchSpec(
      {
        ...INPUT,
        searchOption: {
          searchInIntroduction: true,
          searchInAlias: false,
          searchInTag: true
        },
        selectedType: 'pc',
        selectedLanguage: 'zh-Hans',
        selectedPlatform: 'windows',
        selectedYears: ['2024', 'future'],
        selectedMonths: ['01'],
        sortField: 'released',
        sortOrder: 'asc',
        page: 3,
        limit: 24
      },
      []
    )

    expect(spec).toEqual({
      include: { keywords: [], tags: [], companies: [] },
      exclude: { keywords: [], tags: [], companies: [] },
      searchIn: { introduction: true, alias: false, tag: true },
      filter: {
        type: 'pc',
        language: 'zh-Hans',
        platform: 'windows',
        years: ['2024', 'future'],
        months: ['01'],
        minRatingCount: 0
      },
      sort: { field: 'released', order: 'asc' },
      page: 3,
      limit: 24
    })
  })
})

// 「相关度」只有包含关键词时才有得比
describe('toKeywordSearchSpec 的相关度排序', () => {
  const sortOf = (...suggestions: SearchSuggestionType[]) =>
    toKeywordSearchSpec(
      { ...INPUT, sortField: 'relevance', sortOrder: 'asc' },
      suggestions
    ).sort

  it('有包含关键词时是 relevance, 不带方向', () => {
    expect(sortOf(keyword('kun'))).toBe('relevance')
    expect(
      sortOf(keyword('kun'), { type: 'tag', mode: 'include', name: '纯爱' })
    ).toBe('relevance')
  })

  it.each<[string, SearchSuggestionType[]]>([
    ['只选了标签', [{ type: 'tag', mode: 'include', id: 3, name: '纯爱' }]],
    ['只选了会社', [{ type: 'company', mode: 'include', name: 'Key' }]],
    ['只有排除词', [keyword('moe', 'exclude')]],
    ['关键词全是空白', [keyword('   ')]]
  ])('%s: 按资源更新时间从新到旧, 不理会请求里的方向', (_name, items) => {
    expect(sortOf(...items)).toEqual({
      field: 'resource_update_time',
      order: 'desc'
    })
  })

  it('选了别的排序时原样带上, 有没有关键词都一样', () => {
    const input = { ...INPUT, sortField: 'view', sortOrder: 'asc' } as const
    const expected = { field: 'view', order: 'asc' }
    expect(toKeywordSearchSpec(input, []).sort).toEqual(expected)
    expect(toKeywordSearchSpec(input, [keyword('kun')]).sort).toEqual(expected)
  })
})

describe('searchGalgames', () => {
  const spec = (suggestions: SearchSuggestionType[] = [keyword('kun')]) =>
    toKeywordSearchSpec(INPUT, suggestions)

  beforeEach(() => {
    vi.resetAllMocks()
    isMeiliEnabledMock.mockReturnValue(true)
    resolveTagIdsMock.mockResolvedValue(new Map())
    resolveCompanyIdsMock.mockResolvedValue(new Map())
    queryGalgameIdsMock.mockResolvedValue({ ids: [], total: 0 })
    gameFindManyMock.mockResolvedValue([])
    gameCountMock.mockResolvedValue(0)
  })

  it('索引给出 id 与总数, 卡片由 PG 按同一视角水合, 响应标明 meili', async () => {
    queryGalgameIdsMock.mockResolvedValue({ ids: [5, 2], total: 40 })
    gameFindManyMock.mockResolvedValue([cardRow(2), cardRow(5)])

    const response = await searchGalgames(spec(), SFW_BLOCK)

    expect(queryGalgameIdsMock).toHaveBeenCalledTimes(1)
    expect(queryGalgameIdsMock).toHaveBeenCalledWith({
      q: 'kun',
      filter: 'contentLimit = "sfw" AND NOT tagIds IN [7, 8]',
      sort: ['resourceUpdateTime:desc', 'id:desc'],
      page: 1,
      hitsPerPage: 12,
      attributesToSearchOn: [
        'name',
        'vndbId',
        'vndbRelationId',
        'dlsiteCode',
        'company'
      ]
    })
    expect(gameFindManyMock).toHaveBeenCalledTimes(1)
    expect(gameFindManyMock).toHaveBeenCalledWith({
      where: { id: { in: [5, 2] }, ...SFW_BLOCK_WHERE },
      ...shapeOf(kunModels.game.with(GalgameCardSelectField))
    })
    expect(gameCountMock).not.toHaveBeenCalled()
    expect(response.galgames.map((card) => card.id)).toEqual([5, 2])
    expect(response.total).toBe(40)
    expect(response.engine).toBe('meili')
    expect(response.phonetic).toBe(false)
  })

  // 上一例全是默认值。这一例每个字段都取非默认值, 整体断言交给索引的查询:
  // 页码、每页条数、排序方向、三项筛选、年月、评分门槛、检索选项、排除项, 任何一项映射错了都会红
  it('非默认的搜索条件逐项映射成索引查询', async () => {
    resolveCompanyIdsMock.mockResolvedValue(
      new Map([
        ['Key', [9]],
        ['Leaf', [11, 12]]
      ])
    )
    const customSpec = toKeywordSearchSpec(
      {
        ...INPUT,
        page: 3,
        limit: 24,
        searchOption: {
          searchInIntroduction: true,
          searchInAlias: false,
          searchInTag: true
        },
        selectedType: 'pc',
        selectedLanguage: 'zh-Hans',
        selectedPlatform: 'windows',
        selectedYears: ['2024', 'future'],
        selectedMonths: ['01', '02'],
        sortField: 'rating',
        sortOrder: 'asc',
        minRatingCount: 5
      },
      [
        keyword('kun'),
        keyword('moe', 'exclude'),
        { type: 'tag', mode: 'exclude', id: 6, name: '猎奇' },
        { type: 'company', mode: 'include', name: 'Key' },
        { type: 'company', mode: 'exclude', name: 'Leaf' },
        { type: 'company', mode: 'exclude', id: 13, name: '带 id 的不解析' }
      ]
    )

    await searchGalgames(customSpec, SFW_BLOCK)

    expect(resolveTagIdsMock).toHaveBeenCalledWith([])
    expect(resolveCompanyIdsMock).toHaveBeenCalledWith(['Key', 'Leaf'])
    expect(queryGalgameIdsMock).toHaveBeenCalledTimes(1)
    expect(queryGalgameIdsMock).toHaveBeenCalledWith({
      q: '-"moe" kun',
      filter:
        'type = "pc" AND language = "zh-Hans" AND platform = "windows" AND ' +
        '(releasedYear IN ["future"] OR (releasedYear IN ["2024"] AND releasedMonth IN ["01", "02"])) AND ' +
        'ratingCount >= 5 AND contentLimit = "sfw" AND NOT tagIds IN [7, 8] AND ' +
        'companyIds = 9 AND NOT tagIds IN [6] AND NOT companyIds IN [11, 12, 13]',
      sort: ['weightedRating:asc', 'avgRating:asc', 'id:desc'],
      page: 3,
      hitsPerPage: 24,
      attributesToSearchOn: [
        'name',
        'vndbId',
        'vndbRelationId',
        'dlsiteCode',
        'company',
        'tag',
        'introduction'
      ]
    })
  })

  it.each([
    [
      '只开别名',
      { searchInIntroduction: false, searchInAlias: true, searchInTag: false },
      'alias'
    ],
    [
      '只开标签',
      { searchInIntroduction: false, searchInAlias: false, searchInTag: true },
      'tag'
    ],
    [
      '只开简介',
      { searchInIntroduction: true, searchInAlias: false, searchInTag: false },
      'introduction'
    ]
  ])(
    '检索选项%s: 只多检索对应的那个字段',
    async (_name, searchOption, attribute) => {
      await searchGalgames(
        toKeywordSearchSpec({ ...INPUT, searchOption }, [keyword('kun')]),
        SFW
      )

      expect(queryGalgameIdsMock.mock.calls[0][0].attributesToSearchOn).toEqual(
        ['name', 'vndbId', 'vndbRelationId', 'dlsiteCode', 'company', attribute]
      )
    }
  )

  // 索引的 rankingRules 里 sort 排在词位与 exactness 之前: 只要带了 sort, 后面几条就轮不到
  it('按相关度时不带 sort, 先后交给索引的 rankingRules', async () => {
    await searchGalgames(
      toKeywordSearchSpec({ ...INPUT, sortField: 'relevance' }, [
        keyword('kun')
      ]),
      SFW
    )

    const query = queryGalgameIdsMock.mock.calls[0][0]
    expect(query.q).toBe('kun')
    expect(query.sort).toBeUndefined()
  })

  it('按相关度而 basic 引擎接手时, 按收藏量从多到少', async () => {
    isMeiliEnabledMock.mockReturnValue(false)

    await searchGalgames(
      toKeywordSearchSpec(
        { ...INPUT, sortField: 'relevance', sortOrder: 'asc' },
        [keyword('kun')]
      ),
      SFW
    )

    expect(gameFindManyMock.mock.calls[0][0].orderBy).toEqual([
      { favorite_count: 'desc' },
      { id: 'desc' }
    ])
  })

  it('外部 ID 关键词带着排除词时不走精确直查', async () => {
    await searchGalgames(
      spec([keyword('V1965'), keyword('foo', 'exclude')]),
      SFW
    )

    expect(queryGalgameIdsMock.mock.calls[0][0]).toMatchObject({
      q: '-"foo" V1965',
      filter: 'contentLimit = "sfw"'
    })
  })

  it('索引里陈旧的命中 (库里已删或此视角不可见) 不出现在结果里, 总数仍是索引的', async () => {
    queryGalgameIdsMock.mockResolvedValue({ ids: [1, 2, 3], total: 3 })
    gameFindManyMock.mockResolvedValue([cardRow(3), cardRow(1)])

    const response = await searchGalgames(spec(), SFW)

    expect(response.galgames.map((card) => card.id)).toEqual([1, 3])
    expect(response.total).toBe(3)
    expect(response.engine).toBe('meili')
  })

  it('单个外部 ID 关键词走精确直查: q 为空, 条件进 filter', async () => {
    await searchGalgames(spec([keyword('V1965')]), SFW)

    expect(queryGalgameIdsMock.mock.calls[0][0]).toMatchObject({
      q: '',
      filter:
        '(vndbId = "v1965" OR vndbRelationId = "v1965") AND contentLimit = "sfw"'
    })
  })

  it('不带 id 的标签 / 会社每类合并成一次名称解析, 解析结果进 filter', async () => {
    resolveTagIdsMock.mockResolvedValue(
      new Map([
        ['纯爱', [3, 4]],
        ['猎奇', [6]]
      ])
    )
    resolveCompanyIdsMock.mockResolvedValue(new Map([['Key', [9]]]))

    await searchGalgames(
      spec([
        keyword('kun'),
        { type: 'tag', mode: 'include', name: '纯爱' },
        { type: 'tag', mode: 'include', id: 1, name: '带 id 的不解析' },
        { type: 'tag', mode: 'exclude', name: '猎奇' },
        { type: 'company', mode: 'include', name: 'Key' }
      ]),
      SFW
    )

    expect(resolveTagIdsMock).toHaveBeenCalledTimes(1)
    expect(resolveTagIdsMock).toHaveBeenCalledWith(['纯爱', '猎奇'])
    expect(resolveCompanyIdsMock).toHaveBeenCalledTimes(1)
    expect(resolveCompanyIdsMock).toHaveBeenCalledWith(['Key'])
    expect(queryGalgameIdsMock.mock.calls[0][0].filter).toBe(
      'contentLimit = "sfw" AND tagIds IN [3, 4] AND tagIds = 1 AND companyIds = 9 AND NOT tagIds IN [6]'
    )
  })

  it('必含的标签解析不到任何 id 时直接是空结果, 不查索引也不查库', async () => {
    const response = await searchGalgames(
      spec([keyword('kun'), { type: 'tag', mode: 'include', name: '不存在' }]),
      SFW
    )

    expect(response).toEqual({
      galgames: [],
      total: 0,
      engine: 'meili',
      phonetic: false
    })
    expect(queryGalgameIdsMock).not.toHaveBeenCalled()
    expect(gameFindManyMock).not.toHaveBeenCalled()
  })

  it('关键词全是符号时是空结果, 不变成浏览全部', async () => {
    const response = await searchGalgames(
      spec([keyword('☆'), keyword('！')]),
      SFW
    )

    expect(response).toEqual({
      galgames: [],
      total: 0,
      engine: 'meili',
      phonetic: false
    })
    expect(queryGalgameIdsMock).not.toHaveBeenCalled()
  })

  it('符号夹在别的关键词中间时只略过它', async () => {
    await searchGalgames(spec([keyword('天使'), keyword('☆')]), SFW)

    expect(queryGalgameIdsMock.mock.calls[0][0].q).toBe('天使')
  })

  it('Meilisearch 未启用时只走 basic, 响应标明 basic', async () => {
    isMeiliEnabledMock.mockReturnValue(false)
    gameFindManyMock.mockResolvedValue([cardRow(8)])
    gameCountMock.mockResolvedValue(1)

    const response = await searchGalgames(
      spec([keyword('kun'), { type: 'tag', mode: 'include', name: '纯爱' }]),
      SFW
    )

    expect(queryGalgameIdsMock).not.toHaveBeenCalled()
    // 名称解析只为索引服务: basic 自己按名称匹配, 不为它多查两次库
    expect(resolveTagIdsMock).not.toHaveBeenCalled()
    expect(resolveCompanyIdsMock).not.toHaveBeenCalled()
    expect(gameFindManyMock).toHaveBeenCalledTimes(1)
    expect(gameFindManyMock.mock.calls[0][0]).toMatchObject({
      limit: 12,
      offset: 0
    })
    expect(response.galgames.map((card) => card.id)).toEqual([8])
    expect(response.total).toBe(1)
    expect(response.engine).toBe('basic')
  })

  it('Meilisearch 不可用时换到 basic, 响应标明 basic', async () => {
    queryGalgameIdsMock.mockRejectedValue(meiliDown())
    gameFindManyMock.mockResolvedValue([cardRow(8)])
    gameCountMock.mockResolvedValue(1)

    const response = await searchGalgames(spec(), SFW)

    expect(gameCountMock).toHaveBeenCalledTimes(1)
    expect(response.galgames.map((card) => card.id)).toEqual([8])
    expect(response.engine).toBe('basic')
  })

  it('索引没配好 (排序字段没注册) 时同样换到 basic', async () => {
    queryGalgameIdsMock.mockRejectedValue(
      meiliApiError(400, 'invalid_search_sort')
    )

    const response = await searchGalgames(spec(), SFW)

    expect(gameCountMock).toHaveBeenCalledTimes(1)
    expect(response.engine).toBe('basic')
  })

  it('请求参数被 Meilisearch 拒绝时不换引擎, 抛 MeiliBadRequestError', async () => {
    queryGalgameIdsMock.mockRejectedValue(
      meiliApiError(400, 'malformed_payload')
    )

    await expect(searchGalgames(spec(), SFW)).rejects.toBeInstanceOf(
      MeiliBadRequestError
    )
    expect(gameFindManyMock).not.toHaveBeenCalled()
    expect(gameCountMock).not.toHaveBeenCalled()
  })

  it('名称解析 (PG) 失败原样抛出, 两个引擎都不跑', async () => {
    const pgDown = new Error('pg down')
    resolveTagIdsMock.mockRejectedValue(pgDown)

    await expect(searchGalgames(spec(), SFW)).rejects.toBe(pgDown)
    expect(queryGalgameIdsMock).not.toHaveBeenCalled()
    expect(gameFindManyMock).not.toHaveBeenCalled()
  })

  it('卡片水合 (PG) 失败原样抛出, 不换到 basic', async () => {
    const pgDown = new Error('pg down')
    queryGalgameIdsMock.mockResolvedValue({ ids: [1], total: 1 })
    gameFindManyMock.mockRejectedValue(pgDown)

    await expect(searchGalgames(spec(), SFW)).rejects.toBe(pgDown)
    expect(gameFindManyMock).toHaveBeenCalledTimes(1)
    expect(gameCountMock).not.toHaveBeenCalled()
  })
})

// 主查询一条都没有时按读音再查一次 (server/search/pinyin.ts)。读音键是过滤字段:
// 第二次查询不带 q, 「关键词命中」换成「读音键相等」, 其余筛选与可见性不变
describe('searchGalgames 按读音重查', () => {
  const spec = (
    suggestions: SearchSuggestionType[],
    input: Partial<z.infer<typeof searchSchema>> = {}
  ) => toKeywordSearchSpec({ ...INPUT, ...input }, suggestions)

  // 第一次 (主查询) 0 条, 第二次 (按读音) 给出 hits
  const primaryEmptyThen = (hits: { ids: number[]; total: number }) =>
    queryGalgameIdsMock
      .mockResolvedValueOnce({ ids: [], total: 0 })
      .mockResolvedValueOnce(hits)

  beforeEach(() => {
    vi.resetAllMocks()
    isMeiliEnabledMock.mockReturnValue(true)
    resolveTagIdsMock.mockResolvedValue(new Map())
    resolveCompanyIdsMock.mockResolvedValue(new Map())
    queryGalgameIdsMock.mockResolvedValue({ ids: [], total: 0 })
    gameFindManyMock.mockResolvedValue([])
    gameCountMock.mockResolvedValue(0)
  })

  it('同音错字: 第二次查询按读音键过滤, 结果标明 phonetic', async () => {
    primaryEmptyThen({ ids: [637], total: 1 })
    gameFindManyMock.mockResolvedValue([cardRow(637)])

    const response = await searchGalgames(
      spec([keyword('千恋万华')]),
      SFW_BLOCK
    )

    expect(queryGalgameIdsMock).toHaveBeenCalledTimes(2)
    expect(queryGalgameIdsMock.mock.calls[0][0].q).toBe('千恋万华')
    expect(queryGalgameIdsMock.mock.calls[1][0]).toEqual({
      q: '',
      filter:
        'namePinyin = "qianlianwanhua" AND contentLimit = "sfw" AND NOT tagIds IN [7, 8]',
      sort: ['resourceUpdateTime:desc', 'id:desc'],
      page: 1,
      hitsPerPage: 12
    })
    // 卡片照旧回 PG 取, 套同一个视角
    expect(gameFindManyMock).toHaveBeenCalledWith({
      where: { id: { in: [637] }, ...SFW_BLOCK_WHERE },
      ...shapeOf(kunModels.game.with(GalgameCardSelectField))
    })
    expect(response).toMatchObject({
      galgames: [{ id: 637 }],
      total: 1,
      engine: 'meili',
      phonetic: true
    })
  })

  // 搜索框把「tian mi nv you」拆成四个关键词
  it('直接打拼音走的是同一条路, 拆开的几个词连成一个键', async () => {
    primaryEmptyThen({ ids: [1180], total: 1 })

    await searchGalgames(
      spec(['tian', 'mi', 'nv', 'you'].map((name) => keyword(name))),
      SFW
    )

    expect(queryGalgameIdsMock.mock.calls[1][0].filter).toBe(
      'namePinyin = "tianminvyou" AND contentLimit = "sfw"'
    )
  })

  it('重查也没有: 照旧是 0 条, 不标 phonetic', async () => {
    const response = await searchGalgames(spec([keyword('天气预报')]), SFW)

    expect(queryGalgameIdsMock).toHaveBeenCalledTimes(2)
    expect(response).toEqual({
      galgames: [],
      total: 0,
      engine: 'meili',
      phonetic: false
    })
  })

  it('检索选项开了「别名」: 别名的读音键对得上也算', async () => {
    await searchGalgames(
      spec([keyword('缘之恐')], {
        searchOption: {
          searchInIntroduction: true,
          searchInAlias: true,
          searchInTag: true
        }
      }),
      SFW
    )

    expect(queryGalgameIdsMock.mock.calls[1][0].filter).toBe(
      '(namePinyin = "yuanzhikong" OR aliasPinyin = "yuanzhikong") AND contentLimit = "sfw"'
    )
  })

  it('几个关键词各出一条条件, 其余筛选原样带上', async () => {
    await searchGalgames(
      spec(
        [
          keyword('千恋'),
          keyword('万华'),
          { type: 'tag', mode: 'include', id: 3, name: '纯爱' },
          { type: 'company', mode: 'exclude', id: 9, name: 'Key' }
        ],
        { selectedType: 'pc', selectedYears: ['2016'] }
      ),
      SFW
    )

    expect(queryGalgameIdsMock.mock.calls[1][0].filter).toBe(
      'namePinyin = "qianlian" AND namePinyin = "wanhua" AND type = "pc" AND releasedYear IN ["2016"] AND contentLimit = "sfw" AND tagIds = 3 AND NOT companyIds IN [9]'
    )
  })

  // 读音键是过滤条件, 没有相关度可排
  it('选了「相关度」: 重查按收藏量从多到少', async () => {
    await searchGalgames(
      spec([keyword('千恋万华')], { sortField: 'relevance' }),
      SFW
    )

    expect(queryGalgameIdsMock.mock.calls[0][0].sort).toBeUndefined()
    expect(queryGalgameIdsMock.mock.calls[1][0].sort).toEqual([
      'favoriteCount:desc',
      'id:desc'
    ])
  })

  // total 不随页码变: 读音结果的第 2 页, 主查询仍是 0 条
  it('翻页: 主查询 0 条时重查带同一个页码', async () => {
    primaryEmptyThen({ ids: [20, 21], total: 14 })
    gameFindManyMock.mockResolvedValue([cardRow(20), cardRow(21)])

    const response = await searchGalgames(
      spec([keyword('恋爱')], { page: 2 }),
      SFW
    )

    expect(queryGalgameIdsMock.mock.calls[1][0]).toMatchObject({
      page: 2,
      hitsPerPage: 12
    })
    expect(response).toMatchObject({ total: 14, phonetic: true })
  })

  it('主查询越界页 (这一页没有条目, 但总数不是 0): 不重查', async () => {
    queryGalgameIdsMock.mockResolvedValue({ ids: [], total: 30 })

    const response = await searchGalgames(
      spec([keyword('恋爱')], { page: 9 }),
      SFW
    )

    expect(queryGalgameIdsMock).toHaveBeenCalledTimes(1)
    expect(response).toMatchObject({ total: 30, phonetic: false })
  })

  it.each([
    ['有排除的关键词', [keyword('千恋万华'), keyword('体验版', 'exclude')]],
    ['关键词带假名', [keyword('サクラノ詩')]],
    ['关键词带谚文', [keyword('천련 만화')]],
    ['外部 ID 直查', [keyword('RJ01234567')]],
    [
      '只选了标签, 没有关键词',
      [{ type: 'tag', mode: 'include', id: 3, name: '纯爱' }]
    ]
  ] satisfies [string, SearchSuggestionType[]][])(
    '%s: 没有可比的读音, 不重查',
    async (_, suggestions) => {
      const response = await searchGalgames(spec(suggestions), SFW)

      expect(queryGalgameIdsMock).toHaveBeenCalledTimes(1)
      expect(response.phonetic).toBe(false)
    }
  )

  // 两次查询在同一个 withMeiliEngine 里: 重查时引擎出故障与主查询出故障同样处理
  it('重查时 Meilisearch 不可用: 换到 basic, 不标 phonetic', async () => {
    queryGalgameIdsMock
      .mockResolvedValueOnce({ ids: [], total: 0 })
      .mockRejectedValueOnce(meiliDown())

    const response = await searchGalgames(spec([keyword('千恋万华')]), SFW)

    expect(gameCountMock).toHaveBeenCalledTimes(1)
    expect(response).toMatchObject({ engine: 'basic', phonetic: false })
  })

  // 线上的索引定义落后于代码 (读音键还没登记成过滤字段): 记 error 并降级, 不报「格式错误」
  it('读音键还不是过滤字段: 按没配好处理, 换到 basic', async () => {
    queryGalgameIdsMock
      .mockResolvedValueOnce({ ids: [], total: 0 })
      .mockRejectedValueOnce(meiliApiError(400, 'invalid_search_filter'))

    const response = await searchGalgames(spec([keyword('千恋万华')]), SFW)

    expect(response).toMatchObject({ engine: 'basic', phonetic: false })
  })

  it('basic 引擎不重查', async () => {
    isMeiliEnabledMock.mockReturnValue(false)

    const response = await searchGalgames(spec([keyword('千恋万华')]), SFW)

    expect(queryGalgameIdsMock).not.toHaveBeenCalled()
    expect(response).toEqual({
      galgames: [],
      total: 0,
      engine: 'basic',
      phonetic: false
    })
  })
})
