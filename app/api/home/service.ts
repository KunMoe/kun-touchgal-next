import { createHash } from 'crypto'
import { prisma } from '~/prisma/index'
import { HOME_CACHE_DURATION } from '~/config/cache'
import { GalgameCardSelectField, toGalgameCard } from '~/constants/api/select'
import { toKunIsoDate } from '~/utils/isoDate'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import { getListResourceStatusWhere } from '~/server/viewer/contentVisibility'
import {
  toCacheVariant,
  toPatchWhere,
  type ListView
} from '~/server/viewer/patchVisibility'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { HomeResource } from '~/types/api/home'

const HOME_CACHE_KEY_PREFIX = 'home:v2'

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
  visibilityWhere: Prisma.patchWhereInput,
  statusWhere: Prisma.patch_resourceWhereInput
): Promise<HomeResponse> => {
  const [data, resourcesData] = await Promise.all([
    prisma.patch.findMany({
      orderBy: { created: 'desc' },
      where: visibilityWhere,
      select: GalgameCardSelectField,
      take: 24
    }),
    prisma.patch_resource.findMany({
      orderBy: { created: 'desc' },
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
      },
      take: 6
    })
  ])

  const galgames: GalgameCard[] = data.map(toGalgameCard)

  const resources: HomeResource[] = resourcesData.map((resource) => ({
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

  return { galgames, resources }
}

export const getHomeData = async (view: ListView): Promise<HomeResponse> => {
  const visibilityWhere = toPatchWhere(view.visibility)
  const statusWhere = getListResourceStatusWhere(view)

  const load = () => queryHomeData(visibilityWhere, statusWhere)

  // 只有 shared 视角读写共享缓存 (各视角的含义见 ListView)
  if (view.kind !== 'shared') {
    return homeCache.bypass(load)
  }

  return homeCache.getOrLoad(getHomeCacheKey(toCacheVariant(view)), load)
}
