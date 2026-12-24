import { beforeEach, describe, expect, it, vi } from 'vitest'

// 迁到 server/cache 原语 (T57) 前后, 各缓存写进 Redis 的键与值格式必须逐字节不变:
// 不变才没有上线冷启动, 回滚也不留陈旧命名空间。期望值是在迁移前的实现上跑出来的字面量;
// 要改键的格式就是有意的变更, 连同理由一起改这里。galgame / 首页 / 资源列表的键另由各自的
// viewer-matrix 测试钉住

const { versions, readKeys, writes } = vi.hoisted(() => ({
  versions: new Map<string, string>(),
  readKeys: [] as string[],
  writes: [] as unknown[][]
}))

// 版本键从 versions 里取; 其余键一律当作命中 (返回一份 JSON), 只记下读了哪个键
const readOne = (key: string) => {
  if (key.includes('version') || key.includes('generation')) {
    return versions.get(key) ?? null
  }
  readKeys.push(key)
  return key.startsWith('game:favorite:') ? null : '{"hit":true}'
}

vi.mock('~/lib/redis', () => ({
  getKv: vi.fn(async (key: string) => readOne(key)),
  getKvs: vi.fn(async (keys: string[]) => keys.map(readOne)),
  setKv: vi.fn(async (...args: unknown[]) => {
    writes.push(args)
  }),
  setKvIfAbsent: vi.fn(async () => true),
  delKv: vi.fn(async () => undefined),
  acquireKvLock: vi.fn(async () => 'token'),
  releaseKvLock: vi.fn(async () => undefined)
}))
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({})
)
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))
vi.mock('~/server/cache/stats', () => ({ kunRecordCacheOutcome: vi.fn() }))

import { getTagListCacheKey } from '~/server/tag/cache'
import { getCompanyListCacheKey } from '~/server/company/cache'
import { getGameResourceDetailCacheKey } from '~/server/game/resource/cache'
import { withGameCommentPageCache } from '~/server/game/comment/cache'
import {
  getCachedGameFavoriteStatus,
  setCachedGameFavoriteStatus
} from '~/server/game/cache'
import {
  getCachedAuthUser,
  getCachedUserSession,
  getUserSessionCacheScope,
  getUserSessionInvalidationKv
} from '~/server/auth/sessionCache'

const unreachable = () => Promise.reject(new Error('should hit the cache'))

beforeEach(() => {
  versions.clear()
  readKeys.length = 0
  writes.length = 0
})

describe('列表与分片缓存的键', () => {
  it('标签列表: 版本|页|每页|空段', async () => {
    versions.set('tag:list:version', 'tv1')
    expect(await getTagListCacheKey({ page: 2, limit: 100 })).toBe(
      'tag:list:c1586a75daade0bb'
    )
    versions.clear()
    expect(await getTagListCacheKey({ page: 1, limit: 100 })).toBe(
      'tag:list:c50811faccd02938'
    )
  })

  it('会社列表: 版本|页|每页', async () => {
    versions.set('company:list:version', 'cv1')
    expect(await getCompanyListCacheKey({ page: 2, limit: 100 })).toBe(
      'company:list:1de0edf0178c29ed'
    )
  })

  it('资源详情: 版本|gameId', async () => {
    versions.set('game:resource:detail:version:10', 'rd1')
    expect(await getGameResourceDetailCacheKey(10)).toBe(
      'game:resource:detail:40a2de230eb1ae0d'
    )
  })

  it('评论分页: game、资源、版本、页、每页明文拼接', async () => {
    versions.set('game:comment:version:10', 'cm1')
    await withGameCommentPageCache(10, null, 1, 30, unreachable)
    await withGameCommentPageCache(10, 5, 2, 30, unreachable)
    versions.clear()
    await withGameCommentPageCache(11, null, 1, 30, unreachable)

    expect(readKeys).toEqual([
      'game:comment:10:r0:vcm1:p1:l30',
      'game:comment:10:r5:vcm1:p2:l30',
      'game:comment:11:r0:v0:p1:l30'
    ])
  })
})

describe('收藏状态与会话缓存', () => {
  it('收藏状态: 键带 uid 与 uniqueId, 值是「版本:0/1」', async () => {
    versions.set('game:favorite:version:7', 'fv1')
    const status = await getCachedGameFavoriteStatus('abcd1234', 7)
    expect(status).toEqual({ isFavorite: null, version: 'fv1', canWrite: true })
    await setCachedGameFavoriteStatus('abcd1234', 7, true, status.version)

    versions.clear()
    expect(await getCachedGameFavoriteStatus('abcd1234', 8)).toEqual({
      isFavorite: null,
      version: '0',
      canWrite: true
    })

    expect(readKeys).toEqual([
      'game:favorite:7:abcd1234',
      'game:favorite:8:abcd1234'
    ])
    expect(writes).toEqual([['game:favorite:7:abcd1234', 'fv1:1', 60]])
  })

  it('会话: 代次与按 uid 的版本都进键, 缺失回落 "0"', async () => {
    versions.set('session:user:generation', 'g1')
    versions.set('session:user:version:7', 'u1')
    const scope = await getUserSessionCacheScope(7)
    expect(scope).toEqual({ generation: 'g1', version: 'u1' })
    await getCachedUserSession(7, scope)
    await getCachedAuthUser(7, scope)

    versions.clear()
    expect(await getUserSessionCacheScope(8)).toEqual({
      generation: '0',
      version: '0'
    })

    expect(readKeys).toEqual([
      'session:user:s3:g1:u1:7',
      'session:authuser:g1:u1:7'
    ])
  })

  it('登录时随令牌写入的会话版本键: 不带 TTL', () => {
    const kv = getUserSessionInvalidationKv(7)
    expect(kv).toEqual({
      key: 'session:user:version:7',
      value: expect.any(String)
    })
    expect('ttlSeconds' in kv).toBe(false)
  })
})
