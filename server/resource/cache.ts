import { createHash } from 'crypto'
import * as z from 'zod'
import {
  RESOURCE_LIST_CACHE_DURATION,
  SHARED_LIST_CACHE_MAX_PAGE
} from '~/config/cache'
import { RESOURCE_LIST_PAGE_SIZE } from '~/constants/resource'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  bumpKunVersions,
  KUN_PERSISTENT_VERSION,
  kunVersionScope,
  readKunVersions
} from '~/server/cache/versionScope'
import { resourceSchema } from '~/validations/resource'
import type { ResourceListResponse } from '~/types/api/resource'

const RESOURCE_LIST_CACHE_KEY_PREFIX = 'resource:list:v2'
// 仅列表缓存自用: game 详情缓存的版本键已按 game 分片, 不再复用这个全局键
const RESOURCE_LIST_CONTENT_VERSION = kunVersionScope(
  'resource:list:version:content',
  KUN_PERSISTENT_VERSION
)

const isStatsSort = (input: z.infer<typeof resourceSchema>) =>
  input.sortField === 'download' || input.sortField === 'like'

const cacheSpec = {
  ttlSeconds: RESOURCE_LIST_CACHE_DURATION,
  singleflight: true
} as const
// 按下载数 / 点赞数排序的两种单独记度量。它们的键原先还带一个全站的 stats 版本, 每次下载 /
// 点赞都换一次, 而这两种排序在生产上 12 天只有 169 次请求、没有一次命中 (T25 S0)。现在与
// 别的排序一样只带内容版本, 行序与下载数最多陈旧一个 TTL (server/cache/plan.ts 的
// KUN_TTL_TOLERATED), 不要加回
const resourceListCache = createKunJsonCache<ResourceListResponse>({
  namespace: 'resource:list',
  ...cacheSpec
})
const resourceStatsListCache = createKunJsonCache<ResourceListResponse>({
  namespace: 'resource:list:stats',
  ...cacheSpec
})

export const getResourceListCache = (input: z.infer<typeof resourceSchema>) =>
  isStatsSort(input) ? resourceStatsListCache : resourceListCache

// 页码与每页条数由客户端任取, 只有界面会发的前几页进共享缓存, 其余直连回源:
// 键数以 排序 6 × 页数 × 视角为上界, 匿名请求铸不出更多的键 (P03-03)
export const isSharedResourceListQuery = ({
  page,
  limit
}: z.infer<typeof resourceSchema>) =>
  page <= SHARED_LIST_CACHE_MAX_PAGE && limit === RESOURCE_LIST_PAGE_SIZE

export const invalidateResourceListCache = () =>
  bumpKunVersions([RESOURCE_LIST_CONTENT_VERSION])

export const getResourceListCacheKey = async (
  input: z.infer<typeof resourceSchema>,
  cacheVariant: string
) => {
  const versions = await readKunVersions([RESOURCE_LIST_CONTENT_VERSION])
  if (!versions) {
    return null
  }

  const [contentVersion] = versions
  const parts = [
    contentVersion,
    input.sortField,
    input.sortOrder,
    String(input.page),
    String(input.limit),
    cacheVariant
  ].join('|')
  const hash = createHash('sha1').update(parts).digest('hex').slice(0, 16)
  return `${RESOURCE_LIST_CACHE_KEY_PREFIX}:${hash}`
}
