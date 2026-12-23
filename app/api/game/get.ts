import * as z from 'zod'
import { kunCacheSingleflight } from '~/server/cache/singleflight'
import {
  GAME_NOT_FOUND,
  buildCachedGame,
  getCachedGameContent,
  setCachedGameContent,
  setCachedGameContentIfAbsent,
  withGameFavoriteStatus
} from './_content'
import { getGameSummaryByUniqueId } from './_queries'
import { getGameCacheKey } from '~/server/game/cache'
import type { KunViewer } from '~/server/viewer/contentVisibility'

const uniqueIdSchema = z.object({
  uniqueId: z.string().min(8).max(8)
})

export const getGameById = async (
  input: z.infer<typeof uniqueIdSchema>,
  viewer: KunViewer | null
) => {
  const uid = viewer?.uid ?? 0
  const { uniqueId } = input
  const cached = await getCachedGameContent(uniqueId)
  if (cached.response) {
    return withGameFavoriteStatus(uniqueId, cached.response, uid)
  }

  const queryGameSummary = async () => {
    const summary = await getGameSummaryByUniqueId(uniqueId)
    return summary ? buildCachedGame(summary) : GAME_NOT_FOUND
  }

  // 缓存读失败 (canWrite=false) 不参与单飞, 避免阻塞在锁上
  const game = cached.canWrite
    ? await kunCacheSingleflight({
        cacheKey: getGameCacheKey(uniqueId),
        readCache: () => getCachedGameContent(uniqueId),
        writeCache: async (response) => {
          if (response !== GAME_NOT_FOUND) {
            await setCachedGameContent(uniqueId, response)
          }
        },
        writeCacheIfAbsent: async (response) => {
          if (response !== GAME_NOT_FOUND) {
            await setCachedGameContentIfAbsent(uniqueId, response)
          }
        },
        query: queryGameSummary
      })
    : await queryGameSummary()

  if (game === GAME_NOT_FOUND) {
    return '未找到对应 Galgame'
  }

  return withGameFavoriteStatus(uniqueId, game, uid)
}
