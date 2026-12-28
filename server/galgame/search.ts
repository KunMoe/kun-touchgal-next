import * as z from 'zod'
import { searchSchema } from '~/validations/search'
import {
  buildAttributesToSearchOn,
  buildGalgameSearchFilter,
  buildGalgameSearchSort,
  buildSearchQuery,
  matchExactIdQuery
} from '~/server/search/filter-builder'
import { queryGalgameIds } from '~/server/search/query'
import { toPhoneticQueryKeys } from '~/server/search/pinyin'
import { toSearchText } from '~/server/search/text'
import {
  resolveCompanyIdsByNames,
  resolveTagIdsByNames
} from '~/server/search/resolve'
import { withMeiliEngine } from '~/server/search/failure'
import { basicKeywordSearch } from '~/server/galgame/basicSearch'
import { fetchGalgameCardsByIds } from '~/server/galgame/cards'
import {
  toSearchVisibility,
  type GameVisibility
} from '~/server/viewer/gameVisibility'
import type { GalgameSearchFilterParams } from '~/server/search/filter-builder'
import type { GalgameIndexQuery } from '~/server/search/query'
import type { GalgameListResponse } from '~/app/api/utils/galgameListCache'
import {
  DEFAULT_GALGAME_SORT_FIELD,
  DEFAULT_GALGAME_SORT_ORDER,
  effectiveMinRatingCount,
  type GalgameSearchSortField,
  type GalgameSortField,
  type GalgameSortOrder
} from '~/utils/galgameFilter'
import type {
  GalgameSearchEngine,
  SearchSuggestionType
} from '~/types/api/search'

// 标签 / 会社建议项: 带 id 的按 id 匹配, 历史载荷里不带 id 的按名称
export interface GalgameSuggestionRef {
  id?: number
  name: string
}

interface GalgameSuggestionGroup {
  keywords: string[]
  tags: GalgameSuggestionRef[]
  companies: GalgameSuggestionRef[]
}

// 'relevance' 没有方向: Meilisearch 不传 sort、由索引的 rankingRules 定先后, basic 引擎不会算
// 相关度, 按收藏量从多到少
type GalgameKeywordSort =
  'relevance' | { field: GalgameSortField; order: GalgameSortOrder }

// 一次关键词搜索要什么, 与用哪个引擎无关
export interface GalgameKeywordSearchSpec {
  include: GalgameSuggestionGroup
  exclude: GalgameSuggestionGroup
  searchIn: { introduction: boolean; alias: boolean; tag: boolean }
  filter: {
    type: string
    language: string
    platform: string
    years: string[]
    months: string[]
    minRatingCount: number
  }
  sort: GalgameKeywordSort
  page: number
  limit: number
}

export interface GalgameSearchResponse extends GalgameListResponse {
  engine: GalgameSearchEngine
  // 关键词一条都没搜到, 这些是按读音找出来的 (千恋万华 → 千恋＊万花)。只有 Meilisearch 会这样
  // 重查, basic 引擎恒为 false
  phonetic: boolean
}

// 相关度比的是包含的关键词。只选了标签 / 会社 (或只有排除词) 时每部作品都一样相关, 换成作品列表的
// 默认排序
const toKeywordSort = (
  field: GalgameSearchSortField,
  order: GalgameSortOrder,
  includedKeywords: string[]
): GalgameKeywordSort => {
  if (field !== 'relevance') {
    return { field, order }
  }
  return includedKeywords.length > 0
    ? 'relevance'
    : { field: DEFAULT_GALGAME_SORT_FIELD, order: DEFAULT_GALGAME_SORT_ORDER }
}

export const toKeywordSearchSpec = (
  input: z.infer<typeof searchSchema>,
  suggestions: SearchSuggestionType[]
): GalgameKeywordSearchSpec => {
  const groupOf = (mode: SearchSuggestionType['mode']) => {
    const ofType = (type: SearchSuggestionType['type']) =>
      suggestions.filter((item) => item.type === type && item.mode === mode)
    return {
      keywords: ofType('keyword')
        .map((item) => item.name.trim())
        .filter(Boolean),
      tags: ofType('tag').map(({ id, name }) => ({ id, name })),
      companies: ofType('company').map(({ id, name }) => ({ id, name }))
    }
  }

  const include = groupOf('include')

  return {
    include,
    exclude: groupOf('exclude'),
    searchIn: {
      introduction: input.searchOption.searchInIntroduction,
      alias: input.searchOption.searchInAlias,
      tag: input.searchOption.searchInTag
    },
    filter: {
      type: input.selectedType,
      language: input.selectedLanguage,
      platform: input.selectedPlatform,
      years: input.selectedYears,
      months: input.selectedMonths,
      minRatingCount: effectiveMinRatingCount(
        input.sortField,
        input.minRatingCount
      )
    },
    sort: toKeywordSort(input.sortField, input.sortOrder, include.keywords),
    page: input.page,
    limit: input.limit
  }
}

type NameToIds = Map<string, number[]>

// 带 id 的建议项直接用 id; 不带 id 的取名称解析出的 id 集合 (没解析到就是空组)
const toIdGroups = (refs: GalgameSuggestionRef[], nameToIds: NameToIds) =>
  refs.map((ref) =>
    typeof ref.id === 'number' ? [ref.id] : (nameToIds.get(ref.name) ?? [])
  )

const namesWithoutId = (...groups: GalgameSuggestionRef[][]) =>
  groups
    .flat()
    .filter((ref) => typeof ref.id !== 'number')
    .map((ref) => ref.name)

interface KeywordIndexQueries {
  primary: GalgameIndexQuery
  // 主查询一条都没有时按读音再查一次用的; null 表示这次搜索没有可比的读音 (server/search/pinyin.ts)
  phonetic: GalgameIndexQuery | null
}

// 索引按 id 过滤: 不带 id 的标签 / 会社先按名称解析成 id 集合。每类合并为一条 PG 查询,
// 建议项都带 id 时不查库。返回 null 表示条件不可能命中 (必含的标签 / 会社解析为空集, 或关键词
// 全是符号)
const toIndexQueries = async (
  spec: GalgameKeywordSearchSpec,
  visibility: GameVisibility
): Promise<KeywordIndexQueries | null> => {
  const { include, exclude, searchIn, filter, sort } = spec
  // 索引里没有符号, 全是符号的关键词规整后什么都不剩: 空的 q 会变成浏览全部
  if (
    include.keywords.length > 0 &&
    !include.keywords.some((keyword) => toSearchText(keyword))
  ) {
    return null
  }

  const [tagNameToIds, companyNameToIds] = await Promise.all([
    resolveTagIdsByNames(namesWithoutId(include.tags, exclude.tags)),
    resolveCompanyIdsByNames(
      namesWithoutId(include.companies, exclude.companies)
    )
  ])
  // 单一外部 ID 关键词 (vndb / dlsite) 走精确直查: 以 filter 替代全文匹配
  const exactId = matchExactIdQuery(include.keywords, exclude.keywords)

  const filterParams: GalgameSearchFilterParams = {
    selectedType: filter.type,
    selectedLanguage: filter.language,
    selectedPlatform: filter.platform,
    years: filter.years,
    months: filter.months,
    minRatingCount: filter.minRatingCount,
    ...toSearchVisibility(visibility),
    includeTagIdGroups: toIdGroups(include.tags, tagNameToIds),
    includeCompanyIdGroups: toIdGroups(include.companies, companyNameToIds),
    excludeTagIds: toIdGroups(exclude.tags, tagNameToIds).flat(),
    excludeCompanyIds: toIdGroups(exclude.companies, companyNameToIds).flat()
  }
  const indexFilter = buildGalgameSearchFilter({
    ...filterParams,
    exactId: exactId ?? undefined
  })
  if (indexFilter === null) {
    return null
  }

  // 外部 ID 的直查没有读音可比。筛选与可见性照旧, 只是把「关键词命中」换成「读音键相等」
  const phoneticKeys = exactId
    ? null
    : toPhoneticQueryKeys(include.keywords, exclude.keywords)
  const phoneticFilter =
    phoneticKeys &&
    buildGalgameSearchFilter({
      ...filterParams,
      phonetic: { keys: phoneticKeys, inAlias: searchIn.alias }
    })

  return {
    primary: {
      q: exactId ? '' : buildSearchQuery(include.keywords, exclude.keywords),
      filter: indexFilter,
      sort:
        sort === 'relevance'
          ? undefined
          : buildGalgameSearchSort(sort.field, sort.order),
      page: spec.page,
      hitsPerPage: spec.limit,
      attributesToSearchOn: buildAttributesToSearchOn({
        searchInIntroduction: searchIn.introduction,
        searchInAlias: searchIn.alias,
        searchInTag: searchIn.tag
      })
    },
    phonetic: phoneticFilter
      ? {
          q: '',
          filter: phoneticFilter,
          // 读音键是过滤条件, 没有相关度可排: 选了「相关度」时按收藏量从多到少 (basic 引擎
          // 也是这样), 末位的 id 让翻页稳定
          sort:
            sort === 'relevance'
              ? buildGalgameSearchSort('favorite', 'desc')
              : buildGalgameSearchSort(sort.field, sort.order),
          page: spec.page,
          hitsPerPage: spec.limit
        }
      : null
  }
}

// 主查询一条都没有才按读音重查, 重查也没有就照旧回 0 条。看的是 total 不是这一页的条数:
// total 不随页码变, 所以翻到读音结果的第 2 页时主查询仍是 0 条, 走的还是这条路, 请求里不用带
// 「上一页是按读音找的」
const queryIndex = async (queries: KeywordIndexQueries) => {
  const found = await queryGalgameIds(queries.primary)
  if (found.total > 0 || !queries.phonetic) {
    return { ...found, phonetic: false }
  }
  const similar = await queryGalgameIds(queries.phonetic)
  return { ...similar, phonetic: similar.total > 0 }
}

export const searchGalgames = async (
  spec: GalgameKeywordSearchSpec,
  visibility: GameVisibility
): Promise<GalgameSearchResponse> => {
  const result = await withMeiliEngine(
    async () => {
      // 名称解析读的是 PG, 只有走索引时才需要 (basic 自己按名称匹配)。它的失败不是
      // Meilisearch 的错误, withMeiliEngine 原样抛出, 不换引擎
      const queries = await toIndexQueries(spec, visibility)
      return queries
        ? queryIndex(queries)
        : { ids: [], total: 0, phonetic: false }
    },
    () => basicKeywordSearch(spec, visibility)
  )
  if (result.engine === 'basic') {
    return { ...result.value, engine: 'basic', phonetic: false }
  }

  return {
    galgames: await fetchGalgameCardsByIds(result.value.ids, visibility),
    total: result.value.total,
    engine: 'meili',
    phonetic: result.value.phonetic
  }
}
