import {
  COMMENT_CACHE_DURATION,
  SHARED_LIST_CACHE_MAX_PAGE
} from '~/config/cache'
import { PATCH_COMMENT_PAGE_SIZE } from '~/constants/comment'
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
  kunVersionScope('patch:comment:version', KUN_PERSISTENT_VERSION, patchId)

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

// 页码与每页条数由客户端任取, 只有界面会发的前几页进共享缓存, 其余直连回源 (口径同 P03-03):
// 每个评论区至多 SHARED_LIST_CACHE_MAX_PAGE 个键。评论区本身 (patchId / resourceId) 存不存在
// 由调用方先确认, 不存在的不要传进来
const isSharedCommentPage = (page: number, limit: number) =>
  page <= SHARED_LIST_CACHE_MAX_PAGE && limit === PATCH_COMMENT_PAGE_SIZE

export const withPatchCommentPageCache = (
  patchId: number,
  resourceId: number | null,
  page: number,
  limit: number,
  query: () => Promise<PatchCommentPage>
): Promise<PatchCommentPage> =>
  isSharedCommentPage(page, limit)
    ? commentPageCache.getOrLoad(
        getCommentCacheKey(patchId, resourceId, page, limit),
        query
      )
    : commentPageCache.bypass(query)

// 版本号自增使旧分页键一次性全部失效, 陈旧键随 TTL 自然过期
export const invalidatePatchCommentCache = (patchId: number) =>
  bumpKunVersions([commentVersion(patchId)])
