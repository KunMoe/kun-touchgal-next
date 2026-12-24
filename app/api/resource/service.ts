import * as z from 'zod'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { resourceSchema } from '~/validations/resource'
import {
  getResourceListCache,
  getResourceListCacheKey,
  isSharedResourceListQuery
} from '~/server/resource/cache'
import { kunList } from '~/server/db/lists'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate } from '~/utils/isoDate'
import { getListResourceStatusWhere } from '~/server/viewer/contentVisibility'
import {
  toCacheVariant,
  toGameWhere,
  type ListView
} from '~/server/viewer/gameVisibility'
import type { KunFilter } from '~/prisma/builder'
import type { GameResource, ResourceListResponse } from '~/types/api/resource'

const queryGameResource = async (
  input: z.infer<typeof resourceSchema>,
  visibilityWhere: KunFilter<'game'>,
  statusWhere: KunFilter<'game_resource'>
): Promise<ResourceListResponse> => {
  const { sortField, sortOrder } = input

  const orderByField =
    sortField === 'like'
      ? { like_by: { _count: sortOrder } }
      : { [sortField]: sortOrder }

  const matched = prisma.orm.public.game_resource
    .where({ section: 'patch' })
    .where((resource) => resource.game.some(visibilityWhere))
    .where(statusWhere)

  const [resourcesData, total] = await Promise.all([
    matched
      .select(
        'id',
        'name',
        'section',
        'type',
        'language',
        'platform',
        'emulator_type',
        'model_name',
        'download',
        'game_id',
        'created'
      )
      .include('game', (game) => kunRequired(game.select('name', 'unique_id')))
      .include('user', (user) =>
        kunRequired(
          user
            .select('id', 'name', 'avatar', 'role')
            .include('game_resource', (resource) => resource.count())
        )
      )
      .include('links', (link) =>
        link
          .select('size')
          .orderBy((link) => link.sort_order.asc())
          .limit(1)
      )
      // 点赞 / 下载数大量并列, 无 id 兜底时并列项顺序随执行计划漂移, 翻页会重复或漏项
      .with(kunPageSlice(input, [orderByField, { id: sortOrder }]))
      .all(),
    kunCount(matched)
  ])

  const resources: GameResource[] = resourcesData.map((resource) => ({
    id: resource.id,
    name: resource.name,
    section: resource.section,
    uniqueId: resource.game.unique_id,
    type: kunList(resource.type),
    language: kunList(resource.language),
    platform: kunList(resource.platform),
    emulatorType: kunList(resource.emulator_type),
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
      resourceCount: resource.user.game_resource,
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
