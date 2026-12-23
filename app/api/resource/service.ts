import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { resourceSchema } from '~/validations/resource'
import {
  getResourceListCache,
  getResourceListCacheKey,
  isSharedResourceListQuery
} from '~/server/resource/cache'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'
import { getListResourceStatusWhere } from '~/server/viewer/contentVisibility'
import {
  toCacheVariant,
  toPatchWhere,
  type ListView
} from '~/server/viewer/patchVisibility'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { PatchResource, ResourceListResponse } from '~/types/api/resource'

const queryPatchResource = async (
  input: z.infer<typeof resourceSchema>,
  visibilityWhere: Prisma.patchWhereInput,
  statusWhere: Prisma.patch_resourceWhereInput
): Promise<ResourceListResponse> => {
  const { sortField, sortOrder } = input

  const orderByField: Prisma.patch_resourceOrderByWithRelationInput =
    sortField === 'like'
      ? { like_by: { _count: sortOrder } }
      : { [sortField]: sortOrder }

  const [resourcesData, total] = await Promise.all([
    prisma.patch_resource.findMany({
      // 点赞 / 下载数大量并列, 无 id 兜底时并列项顺序随执行计划漂移, 翻页会重复或漏项
      ...kunPageSlice(input, [orderByField, { id: sortOrder }]),
      where: { patch: visibilityWhere, section: 'patch', ...statusWhere },
      select: {
        id: true,
        name: true,
        section: true,
        type: true,
        language: true,
        platform: true,
        emulator_type: true,
        model_name: true,
        download: true,
        patch_id: true,
        created: true,
        patch: {
          select: {
            name: true,
            unique_id: true
          }
        },
        user: {
          select: {
            id: true,
            name: true,
            avatar: true,
            role: true,
            _count: {
              select: { patch_resource: true }
            }
          }
        },
        links: {
          orderBy: { sort_order: 'asc' },
          take: 1,
          select: {
            size: true
          }
        }
      }
    }),
    prisma.patch_resource.count({
      where: { patch: visibilityWhere, section: 'patch', ...statusWhere }
    })
  ])

  const resources: PatchResource[] = resourcesData.map((resource) => ({
    id: resource.id,
    name: resource.name,
    section: resource.section,
    uniqueId: resource.patch.unique_id,
    type: resource.type,
    language: resource.language,
    platform: resource.platform,
    emulatorType: resource.emulator_type,
    modelName: resource.model_name,
    primaryLink: resource.links[0] ? { size: resource.links[0].size } : null,
    download: resource.download,
    patchId: resource.patch_id,
    patchName: resource.patch.name,
    created: toKunIsoDate(resource.created),
    user: {
      id: resource.user.id,
      name: resource.user.name,
      avatar: resource.user.avatar,
      resourceCount: resource.user._count.patch_resource,
      role: resource.user.role
    }
  }))

  return { resources, total }
}

export const getPatchResource = async (
  input: z.infer<typeof resourceSchema>,
  view: ListView
): Promise<ResourceListResponse> => {
  const visibilityWhere = toPatchWhere(view.visibility)
  const statusWhere = getListResourceStatusWhere(view)

  const cache = getResourceListCache(input)
  const load = () => queryPatchResource(input, visibilityWhere, statusWhere)

  // 只有 shared 视角的前几页读写共享缓存 (各视角的含义见 ListView), 其余按设计直读
  if (view.kind !== 'shared' || !isSharedResourceListQuery(input)) {
    return cache.bypass(load)
  }

  return cache.getOrLoad(
    getResourceListCacheKey(input, toCacheVariant(view)),
    load
  )
}
