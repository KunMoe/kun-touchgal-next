import * as z from 'zod'
import { kunCacheSingleflight } from '~/server/cache/singleflight'
import {
  GAME_NOT_FOUND,
  buildGameIntroduction,
  getCachedGameIntroduction,
  setCachedGameIntroduction,
  setCachedGameIntroductionIfAbsent
} from '../_content'
import { getGameIntroductionContentByUniqueId } from '../_queries'
import { getGameIntroductionCacheKey } from '~/server/game/cache'

const uniqueIdSchema = z.object({
  uniqueId: z.string().min(8).max(8)
})

export const getGameIntroduction = async (
  input: z.infer<typeof uniqueIdSchema>
) => {
  const { uniqueId } = input

  const cached = await getCachedGameIntroduction(uniqueId)
  if (cached.response) {
    return cached.response
  }

  const queryIntroduction = async () => {
    const game = await getGameIntroductionContentByUniqueId(uniqueId)
    if (!game) {
      return GAME_NOT_FOUND
    }
    return buildGameIntroduction(game)
  }

  // 锁挂在 introduction key 的独立 :intro 后缀上, 与 getGamePageData 的 introduction-key 锁分离:
  // 后者持锁写 game+intro 两者, 本路仅写 intro, 共锁会让 pageData 等待者因 game 仍缺失而空耗重试梯
  // 缓存读失败 (canWrite=false) 不参与单飞, 避免阻塞在锁上
  const result = cached.canWrite
    ? await kunCacheSingleflight({
        cacheKey: `${getGameIntroductionCacheKey(uniqueId)}:intro`,
        readCache: () => getCachedGameIntroduction(uniqueId),
        writeCache: async (response) => {
          if (response !== GAME_NOT_FOUND) {
            await setCachedGameIntroduction(uniqueId, response)
          }
        },
        writeCacheIfAbsent: async (response) => {
          if (response !== GAME_NOT_FOUND) {
            await setCachedGameIntroductionIfAbsent(uniqueId, response)
          }
        },
        query: queryIntroduction
      })
    : await queryIntroduction()

  if (result === GAME_NOT_FOUND) {
    return '未找到对应 Galgame'
  }

  return result
}
