import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { prisma } from '~/prisma/index'
import {
  getResourceVisibilityWhere,
  shouldBypassSharedCache,
  type KunViewer
} from '~/app/api/utils/contentVisibility'
import { kunCacheSingleflight } from '~/app/api/utils/cacheSingleflight'
import {
  getCachedPatchResourceDetail,
  getPatchResourceDetailCacheKey,
  setPatchResourceDetailCache,
  setPatchResourceDetailCacheIfAbsent
} from './cache'
import {
  resourceListInclude,
  resourceViewerInclude,
  toPatchResource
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
    const data = await prisma.patch_resource.findMany({
      where: { patch_id: patchId, ...getResourceVisibilityWhere(viewer) },
      include: resourceViewerInclude(patchId, uid),
      orderBy: listOrderBy
    })
    return data.map((resource) =>
      toPatchResource(resource, { isLike: resource.like_by.length > 0 })
    )
  }

  const cacheKey = await getPatchResourceDetailCacheKey(patchId)
  const cached = await getCachedPatchResourceDetail(cacheKey)
  if (cached.response) {
    return applyIsLike(cached.response, uid)
  }

  // 版本号读取失败 (cacheKey 为 null) 与缓存读失败均不参与单飞
  if (!cacheKey || !cached.canWrite) {
    return applyIsLike(await queryPublicResources(patchId), uid)
  }

  const publicResources = await kunCacheSingleflight({
    cacheKey,
    readCache: () => getCachedPatchResourceDetail(cacheKey),
    writeCache: (response) => setPatchResourceDetailCache(cacheKey, response),
    writeCacheIfAbsent: (response) =>
      setPatchResourceDetailCacheIfAbsent(cacheKey, response),
    query: () => queryPublicResources(patchId)
  })
  return applyIsLike(publicResources, uid)
}
