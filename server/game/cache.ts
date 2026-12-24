import { GAME_FAVORITE_CACHE_DURATION } from '~/config/cache'
import { KUN_MARKDOWN_PROFILES } from '~/server/render/profiles'
import { delKv, delKvs, getKvs, setKv } from '~/lib/redis'
import { kunLog } from '~/lib/log.server'
import { prisma } from '~/prisma/index'
import {
  bumpKunVersions,
  KUN_PERSISTENT_VERSION,
  kunVersionScope,
  persistentVersionOf,
  readKunVersion
} from '~/server/cache/versionScope'

const GAME_CACHE_KEY = 'game'
const GAME_INTRODUCTION_CACHE_KEY = 'game:introduction'
const GAME_FAVORITE_CACHE_KEY = 'game:favorite'
// 匿名与读故障时的占位: 这两种结果都不写缓存, 版本号不会被用到
const GAME_FAVORITE_DEFAULT_VERSION = '0'

export const getGameCacheKey = (uniqueId: string) =>
  `${GAME_CACHE_KEY}:${uniqueId}`

export const getGameIntroductionCacheKey = (uniqueId: string) =>
  `${GAME_INTRODUCTION_CACHE_KEY}:v${KUN_MARKDOWN_PROFILES.introduction.version}:${uniqueId}`

const getGameFavoriteCacheKey = (uniqueId: string, uid: number) =>
  `${GAME_FAVORITE_CACHE_KEY}:${uid}:${uniqueId}`

// 按 uid 分片、不带 TTL (volatile-lfu 下不会被驱逐); 删收藏夹而收藏太多、逐个删不完时整体跳一次。
// 收藏状态与它同一次 MGET 读出 (persistentVersionOf 只收 persistent: 要改成 expiring 得先改读法)
const gameFavoriteVersion = (uid: number) =>
  kunVersionScope('game:favorite:version', KUN_PERSISTENT_VERSION, uid)

const serializeGameFavoriteStatus = (version: string, isFavorite: boolean) =>
  `${version}:${isFavorite ? '1' : '0'}`

const parseGameFavoriteStatus = (cachedStatus: string) => {
  const separatorIndex = cachedStatus.lastIndexOf(':')
  if (separatorIndex === -1) {
    return null
  }

  const version = cachedStatus.slice(0, separatorIndex)
  const status = cachedStatus.slice(separatorIndex + 1)
  if (!version || (status !== '1' && status !== '0')) {
    return null
  }

  return {
    version,
    isFavorite: status === '1'
  }
}

type GameFavoriteCacheResult = {
  isFavorite: boolean | null
  version: string
  canWrite: boolean
}

const logGameFavoriteCacheError = (message: string, error: unknown) => {
  kunLog('cache.degraded', { ns: 'game:favorite', op: message }, error)
}

export const getCachedGameFavoriteStatus = async (
  uniqueId: string,
  uid: number
): Promise<GameFavoriteCacheResult> => {
  if (uid <= 0) {
    return {
      isFavorite: false,
      version: GAME_FAVORITE_DEFAULT_VERSION,
      canWrite: false
    }
  }

  let cached: (string | null)[]

  try {
    cached = await getKvs([
      getGameFavoriteCacheKey(uniqueId, uid),
      gameFavoriteVersion(uid).key
    ])
  } catch (error) {
    // Redis 读失败降级为回源数据库: isFavorite=null 使调用方走 Prisma 查询,
    // canWrite=false 使其跳过写回 (慢 Redis 下写回会再耗一个 commandTimeout)
    logGameFavoriteCacheError('Failed to read game favorite cache:', error)
    return {
      isFavorite: null,
      version: GAME_FAVORITE_DEFAULT_VERSION,
      canWrite: false
    }
  }

  const [cachedStatus, currentVersion] = cached
  const version = persistentVersionOf(gameFavoriteVersion(uid), currentVersion)

  if (cachedStatus === null) {
    return {
      isFavorite: null,
      version,
      canWrite: true
    }
  }

  const parsedStatus = parseGameFavoriteStatus(cachedStatus)
  if (!parsedStatus || parsedStatus.version !== version) {
    return {
      isFavorite: null,
      version,
      canWrite: true
    }
  }

  return {
    isFavorite: parsedStatus.isFavorite,
    version,
    canWrite: true
  }
}

export const setCachedGameFavoriteStatus = async (
  uniqueId: string,
  uid: number,
  isFavorite: boolean,
  version?: string
) => {
  if (uid <= 0) {
    return
  }

  // 写缓存失败不应使请求失败; 版本落后的写入会在下次读时被版本比对判为不匹配而回源
  const cacheVersion =
    version ?? (await readKunVersion(gameFavoriteVersion(uid)))
  if (cacheVersion === null) {
    return
  }
  try {
    await setKv(
      getGameFavoriteCacheKey(uniqueId, uid),
      serializeGameFavoriteStatus(cacheVersion, isFavorite),
      GAME_FAVORITE_CACHE_DURATION
    )
  } catch (error) {
    logGameFavoriteCacheError('Failed to write game favorite cache:', error)
  }
}

const getGameContentCacheKeys = (uniqueId: string) => [
  getGameCacheKey(uniqueId),
  getGameIntroductionCacheKey(uniqueId)
]

// 失败仍向上抛出: 调用方一律 best-effort 吞掉, 此处只负责把静默失败记成日志
const delGameContentCacheKeys = async (keys: string[]) => {
  try {
    await delKvs(keys)
  } catch (error) {
    kunLog(
      'cache.invalidate_failed',
      { ns: 'game:content', op: 'del', key: keys.join(',') },
      error
    )
    throw error
  }
}

// 两键走单条 DEL (键数恒为 2, 必在 delKvs 单批内, 故 Redis 单命令原子): 拆成两次
// 删除时, introduction 键失败而 game 键成功会留下"新 summary + 旧 HTML"的不一致缓存
// (introduction 缓存内嵌渲染后 HTML, game 缓存存 raw markdown), 且持续到 TTL 过期
export const invalidateGameContentCache = async (uniqueId: string) => {
  await delGameContentCacheKeys(getGameContentCacheKeys(uniqueId))
}

// 只持有数字 game_id 的写路径 (评分/评论统计变更) 用它失效游戏详情缓存:
// 详情缓存内嵌 ratingSummary 与 _count(评论/资源/收藏), 缓存键按 unique_id.
// 调用方须在事务提交后 best-effort 调用 (事务内失效会被并发读回填旧值, 见 M-04)
export const invalidateGameContentCacheByGameId = async (
  gameIds: number | number[]
) => {
  const ids = Array.isArray(gameIds) ? [...new Set(gameIds)] : [gameIds]
  if (!ids.length) {
    return
  }
  const games = await prisma.orm.public.game
    .where((game) => game.id.in(ids))
    .select('unique_id')
    .all()
  await delGameContentCacheKeys(
    games.flatMap((game) => getGameContentCacheKeys(game.unique_id))
  )
}

export const invalidateGameFavoriteCache = async (
  uniqueId: string,
  uid: number
) => {
  if (uid <= 0) {
    return
  }

  await delKv(getGameFavoriteCacheKey(uniqueId, uid))
}

export const invalidateGameFavoriteCaches = async (
  uniqueIds: string[],
  uid: number
) => {
  if (uid <= 0) {
    return
  }

  const cacheKeys = [...new Set(uniqueIds)].map((uniqueId) =>
    getGameFavoriteCacheKey(uniqueId, uid)
  )
  await delKvs(cacheKeys)
}

export const bumpGameFavoriteCacheVersion = async (uid: number) => {
  if (uid <= 0) {
    return
  }

  await bumpKunVersions([gameFavoriteVersion(uid)])
}
