import { createHash } from 'crypto'
import * as z from 'zod'
import { RESOURCE_LIST_CACHE_DURATION } from '~/config/cache'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  bumpKunVersions,
  KUN_PERSISTENT_VERSION,
  kunVersionScope,
  readKunVersions
} from '~/server/cache/versionScope'
import { resourceSchema } from '~/validations/resource'
import type { ResourceListResponse } from '~/types/api/resource'

const RESOURCE_LIST_CACHE_KEY_PREFIX = 'resource:list'
// 仅列表缓存自用: patch 详情缓存的版本键已按 patch 分片, 不再复用这两个全局键
const RESOURCE_LIST_CONTENT_VERSION = kunVersionScope(
  'resource:list:version:content',
  KUN_PERSISTENT_VERSION
)
const RESOURCE_LIST_STATS_VERSION = kunVersionScope(
  'resource:list:version:stats',
  KUN_PERSISTENT_VERSION
)

const usesStatsVersion = (input: z.infer<typeof resourceSchema>) =>
  input.sortField === 'download' || input.sortField === 'like'

const cacheSpec = {
  ttlSeconds: RESOURCE_LIST_CACHE_DURATION,
  singleflight: true
} as const
// 键带全站 stats 版本的两种排序单独记度量, 供决定它们是否改用纯 TTL
const resourceListCache = createKunJsonCache<ResourceListResponse>({
  namespace: 'resource:list',
  ...cacheSpec
})
const resourceStatsListCache = createKunJsonCache<ResourceListResponse>({
  namespace: 'resource:list:stats',
  ...cacheSpec
})

export const getResourceListCache = (input: z.infer<typeof resourceSchema>) =>
  usesStatsVersion(input) ? resourceStatsListCache : resourceListCache

export const invalidateResourceListCache = () =>
  bumpKunVersions([RESOURCE_LIST_CONTENT_VERSION])

export const invalidateResourceStatsListCache = () =>
  bumpKunVersions([RESOURCE_LIST_STATS_VERSION])

export const getResourceListCacheKey = async (
  input: z.infer<typeof resourceSchema>,
  cacheVariant: string
) => {
  const versions = await readKunVersions(
    usesStatsVersion(input)
      ? [RESOURCE_LIST_CONTENT_VERSION, RESOURCE_LIST_STATS_VERSION]
      : [RESOURCE_LIST_CONTENT_VERSION]
  )
  if (!versions) {
    return null
  }

  // 不按下载 / 点赞排序的键不读 stats 版本, 这一段固定写 '0' (键的格式, 不是版本回落)
  const [contentVersion, statsVersion = '0'] = versions
  const parts = [
    contentVersion,
    statsVersion,
    input.sortField,
    input.sortOrder,
    String(input.page),
    String(input.limit),
    cacheVariant
  ].join('|')
  const hash = createHash('sha1').update(parts).digest('hex').slice(0, 16)
  return `${RESOURCE_LIST_CACHE_KEY_PREFIX}:${hash}`
}
