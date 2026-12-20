import { createHash } from 'crypto'
import {
  GALGAME_LIST_CACHE_DURATION,
  SHARED_LIST_CACHE_MAX_PAGE
} from '~/config/cache'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  toCacheVariant,
  type PublicListView
} from '~/server/viewer/patchVisibility'
import {
  canonicalizeGalgameDateQuery,
  type GalgameDateQuery
} from '~/server/galgame/galgameQuery'
import {
  DEFAULT_GALGAME_FILTER_VALUE,
  DEFAULT_GALGAME_MIN_RATING_COUNT,
  DEFAULT_TAG_COMPANY_MIN_RATING_COUNT,
  GALGAME_LIST_PAGE_SIZE
} from '~/utils/galgameFilter'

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

type GalgameListQuery = Omit<WithGalgameListCacheOptions, 'query' | 'view'>

// 哪些查询进共享缓存: 只有不带筛选的前几页, 其余直连回源。筛选、页码、每页条数与评分人数都由
// 客户端任取, 逐个进键就是匿名请求决定键的数量 (P03-03); 只限取值域也不够, 合法的
// 类型 × 语言 × 平台 × 年月组合本身就多到铸不完。现在每个列表的键数以
// 排序 14 × 页数 × 评分人数 2 × 视角为上界; 标签与会社按 id 各算一份 (不存在的 id 只占一个空结果)
const isSharedGalgameListQuery = ({ input, years, months }: GalgameListQuery) =>
  input.selectedType === DEFAULT_GALGAME_FILTER_VALUE &&
  input.selectedLanguage === DEFAULT_GALGAME_FILTER_VALUE &&
  input.selectedPlatform === DEFAULT_GALGAME_FILTER_VALUE &&
  canonicalizeGalgameDateQuery(years, months).kind === 'any' &&
  input.page <= SHARED_LIST_CACHE_MAX_PAGE &&
  input.limit === GALGAME_LIST_PAGE_SIZE &&
  (input.minRatingCount === DEFAULT_TAG_COMPANY_MIN_RATING_COUNT ||
    input.minRatingCount === DEFAULT_GALGAME_MIN_RATING_COUNT)

// 键照旧带全部维度, 不因准入只放行默认值就省掉: 以后放宽准入时不会有两种查询落到同一个键
export const getGalgameListCacheKey = (
  { cacheKeyPrefix, input, years, months }: GalgameListQuery,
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
  // 只有 shared 视角读写共享缓存 (各视角的含义见 ListView), 并且查询要过准入
  if (options.view.kind !== 'shared' || !isSharedGalgameListQuery(options)) {
    return galgameListCache.bypass(options.query)
  }

  return galgameListCache.getOrLoad(
    getGalgameListCacheKey(options, toCacheVariant(options.view)),
    options.query
  )
}
