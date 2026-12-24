import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { kunModels } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import {
  getResourceVisibilityWhere,
  shouldBypassSharedCache,
  type KunViewer
} from '~/server/viewer/contentVisibility'
import {
  getGameResourceDetailCacheKey,
  gameResourceDetailCache
} from '~/server/game/resource/cache'
import { isExistingGame } from '../_queries'
import {
  resourceInclude,
  resourceViewerInclude,
  toGameResource,
  toViewerResource
} from './_dto'
import type { GameResource } from '~/types/api/game'
import { RESOURCE_STATUS } from '~/constants/contentStatus'

const gameIdSchema = z.object({
  gameId: kunId('游戏 ID')
})

// 按发布时间从新到旧; 迁移数据同一 game 内 created 有并列, id 兜底保证顺序确定
const newestFirst = kunModels.game_resource.fragment((resources) =>
  resources.orderBy([
    (resource) => resource.created.desc(),
    (resource) => resource.id.desc()
  ])
)

// 公开视角查询: 恒按 status=0, 不含 viewer 私有点赞态, 结果可跨 viewer 共享缓存
const queryPublicResources = async (
  gameId: number
): Promise<GameResource[]> => {
  const data = await prisma.orm.public.game_resource
    .where({ game_id: gameId, status: RESOURCE_STATUS.public })
    .with(newestFirst)
    .with(resourceInclude)
    .all()
  return data.map((resource) => toGameResource(resource, { isLike: false }))
}

// 为登录用户在公开列表上叠加个人点赞态 (单次 in 查询, 匿名跳过)
const applyIsLike = async (
  resources: GameResource[],
  uid: number
): Promise<GameResource[]> => {
  if (!uid || resources.length === 0) {
    return resources
  }
  const liked = await prisma.orm.public.user_game_resource_like_relation
    .where({ user_id: uid })
    .where((like) =>
      like.resource_id.in(resources.map((resource) => resource.id))
    )
    .select('resource_id')
    .all()
  const likedIds = new Set(liked.map((relation) => relation.resource_id))
  return resources.map((resource) => ({
    ...resource,
    isLike: likedIds.has(resource.id)
  }))
}

export const getGameResource = async (
  input: z.infer<typeof gameIdSchema>,
  viewer: KunViewer | null
): Promise<GameResource[]> => {
  const { gameId } = input
  const uid = viewer?.uid ?? 0

  // 可见集不同于公开集的 viewer (有 content.viewPending 能力 / 持有待审核资源的作者) 不走共享缓存
  if (await shouldBypassSharedCache(viewer)) {
    return gameResourceDetailCache.bypass(async () => {
      const data = await prisma.orm.public.game_resource
        .where({ game_id: gameId })
        .where(getResourceVisibilityWhere(viewer))
        .with(newestFirst)
        .with(resourceViewerInclude(uid))
        .all()
      return data.map(toViewerResource)
    })
  }

  // 先确认作品存在再碰版本键: 版本键缺失时读侧会铸一个 24 小时的新值, 匿名请求带编造的
  // gameId 就能一次铸出版本键与空列表两个键
  const loadPublic = () => queryPublicResources(gameId)
  const publicResources = (await isExistingGame(gameId))
    ? await gameResourceDetailCache.getOrLoad(
        getGameResourceDetailCacheKey(gameId),
        loadPublic
      )
    : await gameResourceDetailCache.bypass(loadPublic)
  return applyIsLike(publicResources, uid)
}
