import { createHash } from 'crypto'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { HOME_CACHE_DURATION } from '~/config/cache'
import { GalgameCardSelectField, toGalgameCard } from '~/constants/api/select'
import { toKunIsoDate } from '~/utils/isoDate'
import { kunList } from '~/server/db/lists'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import { getListResourceStatusWhere } from '~/server/viewer/contentVisibility'
import {
  toCacheVariant,
  toGameWhere,
  type ListView
} from '~/server/viewer/gameVisibility'
import type { KunFilter } from '~/prisma/builder'
import type { HomeResource } from '~/types/api/home'

const HOME_CACHE_KEY_PREFIX = 'home:v3'

// 与 galgame / resource 列表缓存一致: 键里的视角段取哈希
const getHomeCacheKey = (cacheVariant: string) => {
  const hash = createHash('sha1')
    .update(cacheVariant)
    .digest('hex')
    .slice(0, 16)
  return `${HOME_CACHE_KEY_PREFIX}:${hash}`
}

interface HomeResponse {
  galgames: GalgameCard[]
  resources: HomeResource[]
}

const homeCache = createKunJsonCache<HomeResponse>({
  namespace: 'home',
  ttlSeconds: HOME_CACHE_DURATION,
  singleflight: true
})

const queryHomeData = async (
  visibilityWhere: KunFilter<'game'>,
  statusWhere: KunFilter<'game_resource'>
): Promise<HomeResponse> => {
  const [data, resourcesData] = await Promise.all([
    prisma.orm.public.game
      .where(visibilityWhere)
      .with(GalgameCardSelectField)
      .orderBy((game) => game.created.desc())
      .limit(24)
      .all(),
    prisma.orm.public.game_resource
      .where({ section: 'patch' })
      .where((resource) => resource.game.some(visibilityWhere))
      .where(statusWhere)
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
      .orderBy((resource) => resource.created.desc())
      .limit(6)
      .all()
  ])

  const galgames: GalgameCard[] = data.map(toGalgameCard)

  const resources: HomeResource[] = resourcesData.map((resource) => ({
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

  return { galgames, resources }
}

export const getHomeData = async (view: ListView): Promise<HomeResponse> => {
  const visibilityWhere = toGameWhere(view.visibility)
  const statusWhere = getListResourceStatusWhere(view)

  const load = () => queryHomeData(visibilityWhere, statusWhere)

  // 只有 shared 视角读写共享缓存 (各视角的含义见 ListView)
  if (view.kind !== 'shared') {
    return homeCache.bypass(load)
  }

  return homeCache.getOrLoad(getHomeCacheKey(toCacheVariant(view)), load)
}
