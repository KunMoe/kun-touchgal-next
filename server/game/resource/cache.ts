import { createHash } from 'crypto'
import {
  GAME_RESOURCE_DETAIL_CACHE_DURATION,
  GAME_RESOURCE_DETAIL_VERSION_DURATION
} from '~/config/cache'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  bumpKunVersions,
  kunExpiringVersion,
  kunVersionScope,
  readKunVersion
} from '~/server/cache/versionScope'
import type { GameResource } from '~/types/api/game'

const GAME_RESOURCE_DETAIL_CACHE_KEY_PREFIX = 'game:resource:detail'
// 本缓存装 status=0 的全部 section (app/api/game/resource/get.ts 的公开查询不按 section 过滤), 而资源列表
// 只列 section='patch', 故版本号不复用列表的全局键; 版本键按 game 分片, 失效信号与缓存键同粒度,
// A 游戏的写入不冲掉 B 游戏的缓存。分片键带 TTL 才不会随 game 数无界积累, 所以是
// expiring: 缺失时铸造随机新命名空间, 不回落固定值 (见 server/cache/versionScope.ts)
const gameResourceDetailVersion = (gameId: number) =>
  kunVersionScope(
    'game:resource:detail:version',
    kunExpiringVersion(GAME_RESOURCE_DETAIL_VERSION_DURATION),
    gameId
  )

export const gameResourceDetailCache = createKunJsonCache<GameResource[]>({
  namespace: 'game:resource:detail',
  ttlSeconds: GAME_RESOURCE_DETAIL_CACHE_DURATION,
  singleflight: true
})

// 任何改动该 game 下 status=0 资源的 mutation (不分 section, 含点赞/下载计数)
// 须在提交后调用; 版本号一变, 对应缓存键自动失效。section='patch' 的变更另需调用
// invalidateResourceListCache
export const invalidateGameResourceDetailCache = (gameId: number) =>
  bumpKunVersions([gameResourceDetailVersion(gameId)])

export const getGameResourceDetailCacheKey = async (gameId: number) => {
  const version = await readKunVersion(gameResourceDetailVersion(gameId))
  if (version === null) {
    return null
  }

  const parts = [version, String(gameId)].join('|')
  const hash = createHash('sha1').update(parts).digest('hex').slice(0, 16)
  return `${GAME_RESOURCE_DETAIL_CACHE_KEY_PREFIX}:${hash}`
}
