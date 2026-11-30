import { createHash } from 'crypto'
import { GALGAME_LIST_CACHE_DURATION } from '~/config/cache'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  toCacheVariant,
  type PublicListView
} from '~/server/viewer/patchVisibility'

const normalizeFilterValues = (values: string[]) => [...new Set(values)].sort()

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
    normalizeFilterValues(years).join(','),
    normalizeFilterValues(months).join(','),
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
