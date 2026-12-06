import { createHash } from 'crypto'
import { GALGAME_LIST_CACHE_DURATION } from '~/config/cache'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  toCacheVariant,
  type PublicListView
} from '~/server/viewer/patchVisibility'
import {
  canonicalizeGalgameDateQuery,
  type GalgameDateQuery
} from '~/server/galgame/galgameQuery'

// 年月在键里只由规范形决定 (Prisma 与 Meilisearch 的条件读的也是它): 语义相同 ⇒ 键相同,
// 年份含 all 时再带随机串也铸不出新键 (P03-03)。不筛写 'all|all', 与改动前默认列表的键逐字节相同;
// 其余写规范形的 JSON, 值里带逗号或竖线也拼不出别的输入的键 (原先按逗号直接拼接,
// ["2020,2021"] 与 ["2020","2021"] 落到同一个键, 前者查不到东西, 空结果就占住了后者的缓存)
const toDateKeySegment = (query: GalgameDateQuery) =>
  query.kind === 'any' ? 'all|all' : JSON.stringify(query)

export interface GalgameListResponse {
  galgames: GalgameCard[]
  total: number
}

interface GalgameListCacheKeyInput {
  selectedType: string
  selectedLanguage: string
  selectedPlatform: string
  sortField: string
  sortOrder: string
  page: number
  limit: number
  minRatingCount: number
}

interface WithGalgameListCacheOptions {
  cacheKeyPrefix: string
  input: GalgameListCacheKeyInput
  years: string[]
  months: string[]
  // 作品列表不含待审核内容, 没有 personal 视角
  view: PublicListView
  query: () => Promise<GalgameListResponse>
}

// 作品列表、标签页、会社页三个端点共用
const galgameListCache = createKunJsonCache<GalgameListResponse>({
  namespace: 'galgame:list',
  ttlSeconds: GALGAME_LIST_CACHE_DURATION,
  singleflight: true
})

const getGalgameListCacheKey = (
  {
    cacheKeyPrefix,
    input,
    years,
    months
  }: Omit<WithGalgameListCacheOptions, 'query' | 'view'>,
  cacheVariant: string
) => {
  const parts = [
    input.selectedType,
    input.selectedLanguage,
    input.selectedPlatform,
    input.sortField,
    input.sortOrder,
    String(input.page),
    String(input.limit),
    String(input.minRatingCount),
    toDateKeySegment(canonicalizeGalgameDateQuery(years, months)),
    cacheVariant
  ].join('|')
  const hash = createHash('sha1').update(parts).digest('hex').slice(0, 16)
  return `${cacheKeyPrefix}:${hash}`
}

export const withGalgameListCache = async (
  options: WithGalgameListCacheOptions
): Promise<GalgameListResponse> => {
  // 只有 shared 视角读写共享缓存 (各视角的含义见 ListView)
  if (options.view.kind !== 'shared') {
    return galgameListCache.bypass(options.query)
  }

  return galgameListCache.getOrLoad(
    getGalgameListCacheKey(options, toCacheVariant(options.view)),
    options.query
  )
}
