import * as z from 'zod'
import { kunCacheSingleflight } from '~/server/cache/singleflight'
import {
  GAME_NOT_FOUND,
  buildCachedGame,
  buildGameIntroduction,
  getCachedGameContent,
  getCachedGameIntroduction,
  setCachedGameContent,
  setCachedGameContentIfAbsent,
  setCachedGameIntroduction,
  setCachedGameIntroductionIfAbsent,
  withGameFavoriteStatus
} from './_content'
import { getGamePageContentByUniqueId } from './_queries'
import { getGameIntroductionCacheKey } from '~/server/game/cache'
import { kunRecordCacheOutcome } from '~/server/cache/stats'
import type { CachedGame } from './_content'
import type { KunCacheOutcome } from '~/server/cache/stats'
import type { GameIntroduction } from '~/types/api/game'
import type { KunViewer } from '~/server/viewer/contentVisibility'

const uniqueIdSchema = z.object({
  uniqueId: z.string().min(8).max(8)
})

interface GamePageCachePayload {
  game: CachedGame
  intro: GameIntroduction
}

interface GamePageCacheResult {
  response: GamePageCachePayload | null
  canWrite: boolean
}

const readGamePageCache = async (
  uniqueId: string
): Promise<GamePageCacheResult> => {
  const [cachedGame, cachedIntro] = await Promise.all([
    getCachedGameContent(uniqueId),
    getCachedGameIntroduction(uniqueId)
  ])
  return {
    response:
      cachedGame.response && cachedIntro.response
        ? { game: cachedGame.response, intro: cachedIntro.response }
        : null,
    canWrite: cachedGame.canWrite && cachedIntro.canWrite
  }
}

const writeGamePageCache = async (
  uniqueId: string,
  payload: GamePageCachePayload
) => {
  await Promise.all([
    setCachedGameContent(uniqueId, payload.game),
    setCachedGameIntroduction(uniqueId, payload.intro)
  ])
}

const writeGamePageCacheIfAbsent = async (
  uniqueId: string,
  payload: GamePageCachePayload
) => {
  await Promise.all([
    setCachedGameContentIfAbsent(uniqueId, payload.game),
    setCachedGameIntroductionIfAbsent(uniqueId, payload.intro)
  ])
}

const queryGamePage = async (
  uniqueId: string
): Promise<GamePageCachePayload | typeof GAME_NOT_FOUND> => {
  const gameContent = await getGamePageContentByUniqueId(uniqueId)
  if (!gameContent) {
    return GAME_NOT_FOUND
  }

  return {
    game: buildCachedGame(gameContent),
    intro: await buildGameIntroduction(gameContent)
  }
}

// 直读对照的开关: 'off' 时不读写这两个键、不走单飞, 每次直接查库 (结果记为 direct)。
// 调用时读取, 改 pm2 的环境变量后 reload 即生效。失效调用点照常执行, 所以切回 'on' 时
// 缓存里的旧条目最多再活一个 TTL, 切换是可回滚的
const isGameDetailCacheEnabled = () =>
  process.env.KUN_GAME_DETAIL_CACHE !== 'off'

// 不含收藏状态: 它是另一个命名空间 (game:favorite), 两种读法都要查
const loadGamePage = async (uniqueId: string) => {
  const startedAt = performance.now()
  // 只在本请求自己回源时有值, 单飞返回时仍为空即结果来自别人写的缓存 (wait)
  let sourceMs: number | undefined
  const query = async () => {
    const queryStartedAt = performance.now()
    const result = await queryGamePage(uniqueId)
    sourceMs = performance.now() - queryStartedAt
    return result
  }
  const done = (
    result: GamePageCachePayload | typeof GAME_NOT_FOUND,
    outcome: KunCacheOutcome
  ) => {
    kunRecordCacheOutcome(
      'game:page',
      result === GAME_NOT_FOUND ? 'notFound' : outcome,
      performance.now() - startedAt,
      sourceMs
    )
    return result
  }

  if (!isGameDetailCacheEnabled()) {
    return done(await query(), 'direct')
  }

  const cached = await readGamePageCache(uniqueId)
  if (cached.response) {
    return done(cached.response, 'hit')
  }

  // 缓存读失败 (canWrite=false) 不参与单飞, 避免阻塞在锁上
  if (!cached.canWrite) {
    return done(await query(), 'degraded')
  }

  // 锁挂在 introduction key 上, 与 get.ts 的 game key 锁分离,
  // 避免 get.ts 持锁者只写 game 缓存时本路等待者空耗完整重试梯
  const result = await kunCacheSingleflight({
    cacheKey: getGameIntroductionCacheKey(uniqueId),
    readCache: () => readGamePageCache(uniqueId),
    writeCache: async (response) => {
      if (response !== GAME_NOT_FOUND) {
        await writeGamePageCache(uniqueId, response)
      }
    },
    writeCacheIfAbsent: async (response) => {
      if (response !== GAME_NOT_FOUND) {
        await writeGamePageCacheIfAbsent(uniqueId, response)
      }
    },
    query
  })
  return done(result, sourceMs === undefined ? 'wait' : 'miss')
}

// 作品不存在时返回 null: 文案与 404 由调用方决定 (页面读取器调 notFound)
export const getGamePageData = async (
  input: z.infer<typeof uniqueIdSchema>,
  viewer: KunViewer | null
) => {
  const uid = viewer?.uid ?? 0
  const { uniqueId } = input
  const result = await loadGamePage(uniqueId)
  if (result === GAME_NOT_FOUND) {
    return null
  }

  return {
    game: await withGameFavoriteStatus(uniqueId, result.game, uid),
    intro: result.intro
  }
}
