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
  toGameWhere,
  type ListView
} from '~/server/viewer/gameVisibility'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { GameResource, ResourceListResponse } from '~/types/api/resource'

const queryGameResource = async (
  input: z.infer<typeof resourceSchema>,
  visibilityWhere: Prisma.gameWhereInput,
  statusWhere: Prisma.game_resourceWhereInput
): Promise<ResourceListResponse> => {
  const { sortField, sortOrder } = input

  const orderByField: Prisma.game_resourceOrderByWithRelationInput =
    sortField === 'like'
      ? { like_by: { _count: sortOrder } }
      : { [sortField]: sortOrder }

  const [resourcesData, total] = await Promise.all([
    prisma.game_resource.findMany({
      // 点赞 / 下载数大量并列, 无 id 兜底时并列项顺序随执行计划漂移, 翻页会重复或漏项
      ...kunPageSlice(input, [orderByField, { id: sortOrder }]),
      where: { game: visibilityWhere, section: 'patch', ...statusWhere },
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
        game_id: true,
        created: true,
        game: {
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
              select: { game_resource: true }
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
    prisma.game_resource.count({
      where: { game: visibilityWhere, section: 'patch', ...statusWhere }
    })
  ])

  const resources: GameResource[] = resourcesData.map((resource) => ({
    id: resource.id,
    name: resource.name,
    section: resource.section,
    uniqueId: resource.game.unique_id,
    type: resource.type,
    language: resource.language,
    platform: resource.platform,
    emulatorType: resource.emulator_type,
    modelName: resource.model_name,
    primaryLink: resource.links[0] ? { size: resource.links[0].size } : null,
    download: resource.download,
    gameId: resource.game_id,
    gameName: resource.game.name,
    created: toKunIsoDate(resource.created),
    user: {
      id: resource.user.id,
      name: resource.user.name,
      avatar: resource.user.avatar,
      resourceCount: resource.user._count.game_resource,
      role: resource.user.role
    }
  }))

  return { resources, total }
}

export const getGameResource = async (
  input: z.infer<typeof resourceSchema>,
  view: ListView
): Promise<ResourceListResponse> => {
  const visibilityWhere = toGameWhere(view.visibility)
  const statusWhere = getListResourceStatusWhere(view)

  const cache = getResourceListCache(input)
  const load = () => queryGameResource(input, visibilityWhere, statusWhere)

  // 只有 shared 视角的前几页读写共享缓存 (各视角的含义见 ListView), 其余按设计直读
  if (view.kind !== 'shared' || !isSharedResourceListQuery(input)) {
    return cache.bypass(load)
  }

  return cache.getOrLoad(
    getResourceListCacheKey(input, toCacheVariant(view)),
    load
  )
}
