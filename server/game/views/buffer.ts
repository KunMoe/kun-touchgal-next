import { redis, runRedisCommand } from '~/lib/redis'

const GAME_VIEWS_BUFFER_KEY = 'kun:touchgal:views:buffer'
const GAME_VIEWS_PENDING_KEY = `${GAME_VIEWS_BUFFER_KEY}:pending`

interface GameViewBufferCheckout {
  key: string
  entries: Record<string, string>
}

export const incrementGameViewBuffer = async (uniqueId: string) => {
  await runRedisCommand(() => redis.hincrby(GAME_VIEWS_BUFFER_KEY, uniqueId, 1))
}

export const checkoutGameViewBuffer =
  async (): Promise<GameViewBufferCheckout | null> => {
    const hasPending = await runRedisCommand(() =>
      redis.eval(
        `
          if redis.call("EXISTS", KEYS[2]) == 0 then
            if redis.call("EXISTS", KEYS[1]) == 0 then
              return 0
            end
            redis.call("RENAME", KEYS[1], KEYS[2])
          end
          return 1
        `,
        2,
        GAME_VIEWS_BUFFER_KEY,
        GAME_VIEWS_PENDING_KEY
      )
    )

    if (hasPending !== 1) {
      return null
    }

    const entries = await runRedisCommand(() =>
      redis.hgetall(GAME_VIEWS_PENDING_KEY)
    )
    if (Object.keys(entries).length === 0) {
      await runRedisCommand(() => redis.del(GAME_VIEWS_PENDING_KEY))
      return null
    }

    return {
      key: GAME_VIEWS_PENDING_KEY,
      entries
    }
  }

export const acknowledgeGameViewBuffer = async (key: string) => {
  if (key !== GAME_VIEWS_PENDING_KEY) {
    throw new Error('Invalid game view buffer pending key')
  }

  await runRedisCommand(() => redis.del(key))
}

export const acknowledgeGameViewBufferEntries = async (
  key: string,
  uniqueIds: string[]
) => {
  if (key !== GAME_VIEWS_PENDING_KEY) {
    throw new Error('Invalid game view buffer pending key')
  }
  if (uniqueIds.length === 0) {
    return
  }

  await runRedisCommand(() => redis.hdel(key, ...uniqueIds))
}
