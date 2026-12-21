import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { prisma } from '~/prisma/index'
import {
  getResourceVisibilityWhere,
  shouldBypassSharedCache,
  type KunViewer
} from '~/server/viewer/contentVisibility'
import {
  getPatchResourceDetailCacheKey,
  patchResourceDetailCache
} from '~/server/patch/resource/cache'
import { isExistingPatch } from '../_queries'
import {
  resourceListInclude,
  resourceViewerInclude,
  toPatchResource,
  toViewerResource
} from './_dto'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { PatchResource } from '~/types/api/patch'
import { RESOURCE_STATUS } from '~/constants/contentStatus'

const patchIdSchema = z.object({
  patchId: kunId('游戏 ID')
})

// 按发布时间从新到旧; 迁移数据同一 patch 内 created 有并列, id 兜底保证顺序确定
const listOrderBy = [
  { created: 'desc' },
  { id: 'desc' }
] satisfies Prisma.patch_resourceOrderByWithRelationInput[]

// 公开视角查询: 恒按 status=0, 不含 viewer 私有点赞态, 结果可跨 viewer 共享缓存
const queryPublicResources = async (
  patchId: number
): Promise<PatchResource[]> => {
  const data = await prisma.patch_resource.findMany({
    where: { patch_id: patchId, status: RESOURCE_STATUS.public },
    include: resourceListInclude(patchId),
    orderBy: listOrderBy
  })
  return data.map((resource) => toPatchResource(resource, { isLike: false }))
}

// 为登录用户在公开列表上叠加个人点赞态 (单次 in 查询, 匿名跳过)
const applyIsLike = async (
  resources: PatchResource[],
  uid: number
): Promise<PatchResource[]> => {
  if (!uid || resources.length === 0) {
    return resources
  }
  const liked = await prisma.user_patch_resource_like_relation.findMany({
    where: {
      user_id: uid,
      resource_id: { in: resources.map((resource) => resource.id) }
    },
    select: { resource_id: true }
  })
  const likedIds = new Set(liked.map((relation) => relation.resource_id))
  return resources.map((resource) => ({
    ...resource,
    isLike: likedIds.has(resource.id)
  }))
}

export const getPatchResource = async (
  input: z.infer<typeof patchIdSchema>,
  viewer: KunViewer | null
): Promise<PatchResource[]> => {
  const { patchId } = input
  const uid = viewer?.uid ?? 0

  // 可见集不同于公开集的 viewer (有 content.viewPending 能力 / 持有待审核资源的作者) 不走共享缓存
  if (await shouldBypassSharedCache(viewer)) {
    return patchResourceDetailCache.bypass(async () => {
      const data = await prisma.patch_resource.findMany({
        where: { patch_id: patchId, ...getResourceVisibilityWhere(viewer) },
        include: resourceViewerInclude(patchId, uid),
        orderBy: listOrderBy
      })
      return data.map(toViewerResource)
    })
  }

  // 先确认作品存在再碰版本键: 版本键缺失时读侧会铸一个 24 小时的新值, 匿名请求带编造的
  // patchId 就能一次铸出版本键与空列表两个键
  const loadPublic = () => queryPublicResources(patchId)
  const publicResources = (await isExistingPatch(patchId))
    ? await patchResourceDetailCache.getOrLoad(
        getPatchResourceDetailCacheKey(patchId),
        loadPublic
      )
    : await patchResourceDetailCache.bypass(loadPublic)
  return applyIsLike(publicResources, uid)
}
