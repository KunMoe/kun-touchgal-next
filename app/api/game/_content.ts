import {
  GAME_CACHE_DURATION,
  GAME_INTRODUCTION_CACHE_DURATION
} from '~/config/cache'
import { toGalgameCardCount } from '~/constants/api/select'
import { getKv, setKv, setKvIfAbsent } from '~/lib/redis'
import { kunLog } from '~/lib/log.server'
import { prisma } from '~/prisma/index'
import { kunList } from '~/server/db/lists'
import { roundOneDecimal } from '~/utils/rating/average'
import { toKunIsoDate } from '~/utils/isoDate'
import { renderKunMarkdown } from '~/server/render/renderKunMarkdown'
import { kunRecordCacheOutcome } from '~/server/cache/stats'
import {
  getCachedGameFavoriteStatus,
  getGameCacheKey,
  getGameIntroductionCacheKey,
  setCachedGameFavoriteStatus
} from '~/server/game/cache'
import type {
  Game,
  GameIntroduction,
  GameRatingSummary
} from '~/types/api/game'
import {
  type getGamePageContentByUniqueId,
  type getGameSummaryByUniqueId
} from './_queries'
import { toTermItem } from '~/server/term/item'

export type CachedGame = Omit<Game, 'isFavorite'>

// 单飞回源中表示"未找到对应 Galgame"的哨兵, 该结果不写入缓存
export const GAME_NOT_FOUND = Symbol('kun-game-not-found')

type GameSummaryContent = NonNullable<
  Awaited<ReturnType<typeof getGameSummaryByUniqueId>>
>
type GamePageContent = NonNullable<
  Awaited<ReturnType<typeof getGamePageContentByUniqueId>>
>
type CachedGameSource = GameSummaryContent | GamePageContent

const getEmptyRatingSummary = (): GameRatingSummary => ({
  average: 0,
  count: 0,
  histogram: Array.from({ length: 10 }, (_, i) => ({
    score: i + 1,
    count: 0
  })),
  recommend: {
    strong_no: 0,
    no: 0,
    neutral: 0,
    yes: 0,
    strong_yes: 0
  }
})

const buildRatingSummary = (
  stat: CachedGameSource['rating_stat']
): GameRatingSummary => {
  if (!stat) {
    return getEmptyRatingSummary()
  }

  return {
    average: roundOneDecimal(stat.avg_overall),
    count: stat.count,
    histogram: [
      { score: 1, count: stat.o1 },
      { score: 2, count: stat.o2 },
      { score: 3, count: stat.o3 },
      { score: 4, count: stat.o4 },
      { score: 5, count: stat.o5 },
      { score: 6, count: stat.o6 },
      { score: 7, count: stat.o7 },
      { score: 8, count: stat.o8 },
      { score: 9, count: stat.o9 },
      { score: 10, count: stat.o10 }
    ],
    recommend: {
      strong_no: stat.rec_strong_no,
      no: stat.rec_no,
      neutral: stat.rec_neutral,
      yes: stat.rec_yes,
      strong_yes: stat.rec_strong_yes
    }
  }
}

export const buildCachedGame = (game: CachedGameSource): CachedGame => ({
  id: game.id,
  uniqueId: game.unique_id,
  vndbId: game.vndb_id,
  vndbRelationId: game.vndb_relation_id,
  bangumiId: game.bangumi_id,
  steamId: game.steam_id,
  dlsiteCode: game.dlsite_code,
  officialLink: game.official_link,
  name: game.name,
  introduction: game.introduction,
  banner: game.banner,
  status: game.status,
  view: game.view,
  download: game.download,
  type: kunList(game.type),
  language: kunList(game.language),
  platform: kunList(game.platform),
  tags: game.tag.map((t) => t.tag.name),
  alias: game.alias.map((a) => a.name),
  contentLimit: game.content_limit,
  ratingSummary: buildRatingSummary(game.rating_stat),
  user: {
    id: game.user.id,
    name: game.user.name,
    avatar: game.user.avatar
  },
  // ISO 8601: 作品页 og 的 article 时间原样取它们, 公开的 GET /api/game 也回它们
  created: toKunIsoDate(game.created),
  updated: toKunIsoDate(game.updated),
  // 读触发器维护的计数列 (db/migrations/0002_patch_counters.sql), 不逐关系去数子表
  _count: toGalgameCardCount(game)
})

export const buildGameIntroduction = async (
  game: GamePageContent
): Promise<GameIntroduction> => ({
  vndbId: game.vndb_id,
  vndbRelationId: game.vndb_relation_id,
  bangumiId: game.bangumi_id,
  steamId: game.steam_id,
  dlsiteCode: game.dlsite_code,
  introduction: (await renderKunMarkdown('introduction', game.introduction))
    .html,
  screenshots: game.screenshot,
  pvLink: game.pv_link,
  released: game.released,
  alias: game.alias.map((a) => a.name),
  tag: game.tag.map((link) => toTermItem(link.tag)),
  company: game.company.map((link) => toTermItem(link.company)),
  created: toKunIsoDate(game.created),
  updated: toKunIsoDate(game.updated),
  resourceUpdateTime: toKunIsoDate(game.resource_update_time)
})

// Redis 读失败时降级为直连数据库 (canWrite=false 表示本次不参与单飞、不写缓存),
// canWrite 语义取自 galgameListCache / comment cache / resource detail cache。
// 刻意不设它们的 parse 失败分支: SET 是原子的不会留半个值, 且键前缀无碰撞
// (game:<8 字符> vs game:favorite: / game:comment: / game:resource:detail:),
// 旧序列化格式仍是合法 JSON, 该分支不可达
export interface GameContentCacheResult<T> {
  response: T | null
  canWrite: boolean
}

const logGameContentCacheError = (message: string, error: unknown) => {
  kunLog('cache.degraded', { ns: 'game:content', op: message }, error)
}

export const getCachedGameContent = async (
  uniqueId: string
): Promise<GameContentCacheResult<CachedGame>> => {
  let cached: string | null

  try {
    cached = await getKv(getGameCacheKey(uniqueId))
  } catch (error) {
    logGameContentCacheError('Failed to read game content cache:', error)
    return { response: null, canWrite: false }
  }
  if (!cached) {
    return { response: null, canWrite: true }
  }

  const parsed = JSON.parse(cached) as CachedGame
  // game:<uniqueId> 的键不带版本段: 上一个构建写下的条目 (最多活 GAME_CACHE_DURATION, 300 秒)
  // 里没有 officialLink 这个键, 读回来是 undefined。按「没有官方链接」补成 null
  return {
    response: { ...parsed, officialLink: parsed.officialLink ?? null },
    canWrite: true
  }
}

export const getCachedGameIntroduction = async (
  uniqueId: string
): Promise<GameContentCacheResult<GameIntroduction>> => {
  let cached: string | null

  try {
    cached = await getKv(getGameIntroductionCacheKey(uniqueId))
  } catch (error) {
    logGameContentCacheError('Failed to read game introduction cache:', error)
    return { response: null, canWrite: false }
  }

  if (!cached) {
    return { response: null, canWrite: true }
  }

  const parsed = JSON.parse(cached) as GameIntroduction
  // 键里的版本段是简介的渲染策略版本, 截图与 PV 拆成独立字段时没有动它: 上一个构建写下的条目
  // (最多活 GAME_INTRODUCTION_CACHE_DURATION, 300 秒) 里没有这两个键, 读回来是 undefined。
  // 按「没有截图、没有 PV」补上
  return {
    response: {
      ...parsed,
      screenshots: parsed.screenshots ?? [],
      pvLink: parsed.pvLink ?? null
    },
    canWrite: true
  }
}

export const setCachedGameContent = async (
  uniqueId: string,
  game: CachedGame
) => {
  await setKv(
    getGameCacheKey(uniqueId),
    JSON.stringify(game),
    GAME_CACHE_DURATION
  )
}

export const setCachedGameIntroduction = async (
  uniqueId: string,
  intro: GameIntroduction
) => {
  await setKv(
    getGameIntroductionCacheKey(uniqueId),
    JSON.stringify(intro),
    GAME_INTRODUCTION_CACHE_DURATION
  )
}

export const setCachedGameContentIfAbsent = async (
  uniqueId: string,
  game: CachedGame
) => {
  await setKvIfAbsent(
    getGameCacheKey(uniqueId),
    JSON.stringify(game),
    GAME_CACHE_DURATION
  )
}

export const setCachedGameIntroductionIfAbsent = async (
  uniqueId: string,
  intro: GameIntroduction
) => {
  await setKvIfAbsent(
    getGameIntroductionCacheKey(uniqueId),
    JSON.stringify(intro),
    GAME_INTRODUCTION_CACHE_DURATION
  )
}

export const getGameFavoriteStatus = async (
  uniqueId: string,
  gameId: number,
  uid: number
) => {
  if (uid <= 0) {
    return false
  }

  const startedAt = performance.now()
  const cachedFavoriteStatus = await getCachedGameFavoriteStatus(uniqueId, uid)
  if (cachedFavoriteStatus.isFavorite !== null) {
    kunRecordCacheOutcome('game:favorite', 'hit', performance.now() - startedAt)
    return cachedFavoriteStatus.isFavorite
  }

  const queryStartedAt = performance.now()
  const relation = await prisma.orm.public.user_game_favorite_folder_relation
    .where({ game_id: gameId })
    .where((favorite) => favorite.folder.some({ user_id: uid }))
    .select('id')
    .first()
  const sourceMs = performance.now() - queryStartedAt

  const isFavorite = Boolean(relation)
  if (cachedFavoriteStatus.canWrite) {
    await setCachedGameFavoriteStatus(
      uniqueId,
      uid,
      isFavorite,
      cachedFavoriteStatus.version
    )
  }

  kunRecordCacheOutcome(
    'game:favorite',
    cachedFavoriteStatus.canWrite ? 'miss' : 'degraded',
    performance.now() - startedAt,
    sourceMs
  )
  return isFavorite
}

export const withGameFavoriteStatus = async (
  uniqueId: string,
  game: CachedGame,
  uid: number
): Promise<Game> => ({
  ...game,
  isFavorite: await getGameFavoriteStatus(uniqueId, game.id, uid)
})
