import { COMMENT_CACHE_DURATION } from '~/config/cache'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  bumpKunVersions,
  KUN_PERSISTENT_VERSION,
  kunVersionScope,
  readKunVersion
} from '~/server/cache/versionScope'
import type { PatchComment } from '~/types/api/patch'

const COMMENT_CACHE_KEY = 'patch:comment'

// 共享缓存承载的是 status=0 公开基线分页 (isLike 全 false),
// 调用方命中后再按 uid 叠加 isLike, 管理员与有自己待审评论的用户走非缓存路径
export interface PatchCommentPage {
  comments: PatchComment[]
  total: number
}

const commentPageCache = createKunJsonCache<PatchCommentPage>({
  namespace: 'patch:comment',
  ttlSeconds: COMMENT_CACHE_DURATION,
  singleflight: true
})

// 按 patch 分片、不带 TTL (volatile-lfu 下不会被驱逐); 要带 TTL 就改成 expiring
const commentVersion = (patchId: number) =>
  kunVersionScope(`patch:comment:version:${patchId}`, KUN_PERSISTENT_VERSION)

// r0 为 patch 评论区, rN 为资源详情页评论区; 版本键仍按 patchId 分片,
// 任一侧写入触发的版本跳变会同时失效两侧分页键
const getCommentCacheKey = async (
  patchId: number,
  resourceId: number | null,
  page: number,
  limit: number
) => {
  const version = await readKunVersion(commentVersion(patchId))
  if (version === null) {
    return null
  }
  return `${COMMENT_CACHE_KEY}:${patchId}:r${resourceId ?? 0}:v${version}:p${page}:l${limit}`
}

export const withPatchCommentPageCache = (
  patchId: number,
  resourceId: number | null,
  page: number,
  limit: number,
  query: () => Promise<PatchCommentPage>
): Promise<PatchCommentPage> =>
  commentPageCache.getOrLoad(
    getCommentCacheKey(patchId, resourceId, page, limit),
    query
  )

// 版本号自增使旧分页键一次性全部失效, 陈旧键随 TTL 自然过期
export const invalidatePatchCommentCache = (patchId: number) =>
  bumpKunVersions([commentVersion(patchId)])
