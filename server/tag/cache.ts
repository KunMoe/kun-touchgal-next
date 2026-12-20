import { createHash } from 'crypto'
import {
  TAG_COMPANY_LIST_CACHE_MAX_PAGE,
  TAG_LIST_CACHE_DURATION
} from '~/config/cache'
import { TAG_COMPANY_LIST_PAGE_SIZE } from '~/utils/galgameFilter'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  bumpKunVersions,
  KUN_PERSISTENT_VERSION,
  kunVersionScope,
  readKunVersion
} from '~/server/cache/versionScope'
import type { Tag } from '~/types/api/tag'

const TAG_LIST_CACHE_KEY_PREFIX = 'tag:list'
const TAG_LIST_VERSION = kunVersionScope(
  'tag:list:version',
  KUN_PERSISTENT_VERSION
)

interface TagListCacheInput {
  page: number
  limit: number
}

export interface TagListResponse {
  tags: Tag[]
  total: number
}

export const tagListCache = createKunJsonCache<TagListResponse>({
  namespace: 'tag:list',
  ttlSeconds: TAG_LIST_CACHE_DURATION,
  singleflight: false
})

// 页码与每页条数由客户端任取, 只有界面会发的查询进共享缓存, 其余直连回源 (P03-03)
export const isSharedTagListQuery = ({ page, limit }: TagListCacheInput) =>
  page <= TAG_COMPANY_LIST_CACHE_MAX_PAGE &&
  limit === TAG_COMPANY_LIST_PAGE_SIZE

export const invalidateTagListCache = () => bumpKunVersions([TAG_LIST_VERSION])

export const getTagListCacheKey = async (input: TagListCacheInput) => {
  const version = await readKunVersion(TAG_LIST_VERSION)
  if (version === null) {
    return null
  }

  // 末段原是屏蔽标签 id: 带屏蔽标签的视角不进共享缓存之后它恒为空, 留着空段让键与旧版逐字节相同
  const parts = [version, String(input.page), String(input.limit), ''].join('|')
  const hash = createHash('sha1').update(parts).digest('hex').slice(0, 16)
  return `${TAG_LIST_CACHE_KEY_PREFIX}:${hash}`
}
