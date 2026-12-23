import {
  COMMENT_CACHE_DURATION,
  SHARED_LIST_CACHE_MAX_PAGE
} from '~/config/cache'
import { GAME_COMMENT_PAGE_SIZE } from '~/constants/comment'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  bumpKunVersions,
  KUN_PERSISTENT_VERSION,
  kunVersionScope,
  readKunVersion
} from '~/server/cache/versionScope'
import type { GameComment } from '~/types/api/game'

const COMMENT_CACHE_KEY = 'game:comment'

// 共享缓存承载的是 status=0 公开基线分页 (isLike 全 false),
// 调用方命中后再按 uid 叠加 isLike, 管理员与有自己待审评论的用户走非缓存路径
export interface GameCommentPage {
  comments: GameComment[]
  total: number
}

const commentPageCache = createKunJsonCache<GameCommentPage>({
  namespace: 'game:comment',
  ttlSeconds: COMMENT_CACHE_DURATION,
  singleflight: true
})

// 按 game 分片、不带 TTL (volatile-lfu 下不会被驱逐); 要带 TTL 就改成 expiring
const commentVersion = (gameId: number) =>
  kunVersionScope('game:comment:version', KUN_PERSISTENT_VERSION, gameId)

// r0 为 game 评论区, rN 为资源详情页评论区; 版本键仍按 gameId 分片,
// 任一侧写入触发的版本跳变会同时失效两侧分页键
const getCommentCacheKey = async (
  gameId: number,
  resourceId: number | null,
  page: number,
  limit: number
) => {
  const version = await readKunVersion(commentVersion(gameId))
  if (version === null) {
    return null
  }
  return `${COMMENT_CACHE_KEY}:${gameId}:r${resourceId ?? 0}:v${version}:p${page}:l${limit}`
}

// 页码与每页条数由客户端任取, 只有界面会发的前几页进共享缓存, 其余直连回源 (口径同 P03-03):
// 每个评论区至多 SHARED_LIST_CACHE_MAX_PAGE 个键。评论区本身 (gameId / resourceId) 存不存在
// 由调用方先确认, 不存在的不要传进来
const isSharedCommentPage = (page: number, limit: number) =>
  page <= SHARED_LIST_CACHE_MAX_PAGE && limit === GAME_COMMENT_PAGE_SIZE

export const withGameCommentPageCache = (
  gameId: number,
  resourceId: number | null,
  page: number,
  limit: number,
  query: () => Promise<GameCommentPage>
): Promise<GameCommentPage> =>
  isSharedCommentPage(page, limit)
    ? commentPageCache.getOrLoad(
        getCommentCacheKey(gameId, resourceId, page, limit),
        query
      )
    : commentPageCache.bypass(query)

// 版本号自增使旧分页键一次性全部失效, 陈旧键随 TTL 自然过期
export const invalidateGameCommentCache = (gameId: number) =>
  bumpKunVersions([commentVersion(gameId)])
