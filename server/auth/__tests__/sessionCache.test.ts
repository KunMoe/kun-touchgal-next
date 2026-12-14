import { beforeEach, describe, expect, it, vi } from 'vitest'

const { kvStore, getKvMock, setKvMock } = vi.hoisted(() => {
  const kvStore = new Map<string, string>()
  return {
    kvStore,
    getKvMock: vi.fn(async (key: string) => kvStore.get(key) ?? null),
    setKvMock: vi.fn(async (key: string, value: string) => {
      kvStore.set(key, value)
    })
  }
})

vi.mock('~/lib/redis', () => ({
  getKv: getKvMock,
  setKv: setKvMock
}))

import {
  BULK_SESSION_INVALIDATION_THRESHOLD,
  getCachedAuthUser,
  getCachedUserSession,
  getUserSessionCacheScope,
  invalidateUserSession,
  invalidateUserSessions,
  setCachedAuthUser,
  setCachedUserSession,
  type AuthUserCache
} from '~/server/auth/sessionCache'
import type { UserState } from '~/types/api/session'

const uid = 7
const authUser: AuthUserCache = {
  id: uid,
  name: 'kun',
  role: 1,
  status: 0,
  blocked_tag_ids: [10, 20],
  securityStamp: 0
}
const userState: UserState = {
  uid,
  name: 'kun',
  avatar: '',
  bio: '',
  moemoepoint: 0,
  role: 1,
  dailyCheckIn: 0,
  dailyUploadMb: { used: 12.5, limit: 5120 },
  enableEmailNotice: true,
  allowPrivateMessage: true,
  blockedTagIds: []
}

beforeEach(() => {
  vi.clearAllMocks()
  kvStore.clear()
})

describe('auth-user 缓存', () => {
  it('写入后按同一 scope 可读回完整字段', async () => {
    const scope = await getUserSessionCacheScope(uid)
    await setCachedAuthUser(uid, authUser, scope)

    await expect(getCachedAuthUser(uid, scope)).resolves.toEqual(authUser)
  })

  it('invalidateUserSession 使旧 scope 缓存失效 (key 随 version 漂移)', async () => {
    const oldScope = await getUserSessionCacheScope(uid)
    await setCachedAuthUser(uid, authUser, oldScope)

    await invalidateUserSession(uid)
    const newScope = await getUserSessionCacheScope(uid)

    expect(newScope.version).not.toBe(oldScope.version)
    await expect(getCachedAuthUser(uid, newScope)).resolves.toBeNull()
  })

  it('scope 漂移后用旧 scope 写入在当前 scope 下不可见 (命名空间隔离)', async () => {
    const staleScope = await getUserSessionCacheScope(uid)
    await invalidateUserSession(uid)

    await setCachedAuthUser(uid, authUser, staleScope)

    const currentScope = await getUserSessionCacheScope(uid)
    await expect(getCachedAuthUser(uid, currentScope)).resolves.toBeNull()
  })

  it('invalidateUserSessions 空数组不写 Redis, 小批次按去重 uid 各自失效', async () => {
    await invalidateUserSessions([])
    expect(setKvMock).not.toHaveBeenCalled()

    const scopeA = await getUserSessionCacheScope(11)
    const scopeB = await getUserSessionCacheScope(22)
    const scopeUnrelated = await getUserSessionCacheScope(33)

    await invalidateUserSessions([11, 22, 11])

    expect(setKvMock).toHaveBeenCalledTimes(2)
    expect((await getUserSessionCacheScope(11)).version).not.toBe(
      scopeA.version
    )
    expect((await getUserSessionCacheScope(22)).version).not.toBe(
      scopeB.version
    )
    expect(await getUserSessionCacheScope(33)).toEqual(scopeUnrelated)
  })

  it('invalidateUserSessions 超过阈值时改为单次整体翻代', async () => {
    const scope = await getUserSessionCacheScope(999)
    const many = Array.from(
      { length: BULK_SESSION_INVALIDATION_THRESHOLD + 1 },
      (_, index) => index + 1
    )

    await invalidateUserSessions(many)

    expect(setKvMock).toHaveBeenCalledTimes(1)
    expect(setKvMock).toHaveBeenCalledWith(
      'session:user:generation',
      expect.any(String)
    )
    expect((await getUserSessionCacheScope(999)).generation).not.toBe(
      scope.generation
    )
  })
})

describe('会话 (UserState) 缓存', () => {
  it('写入后按同一 scope 读回', async () => {
    const scope = await getUserSessionCacheScope(uid)
    await setCachedUserSession(uid, userState, scope)

    await expect(getCachedUserSession(uid, scope)).resolves.toEqual({
      user: userState,
      scope
    })
  })

  // 上一版把快照写在不带形状版本的键下 (session:user:<代次>:<版本>:<uid>), 里面没有 dailyUploadMb
  it('旧形状的条目 (dailyUploadLimit 是裸数字, 没有 dailyUploadMb) 当作未命中', async () => {
    const { dailyUploadMb, ...rest } = userState
    const legacy = { ...rest, dailyImageLimit: 0, dailyUploadLimit: 12.5 }
    const scope = await getUserSessionCacheScope(uid)
    await setCachedUserSession(uid, legacy as unknown as UserState, scope)

    await expect(getCachedUserSession(uid, scope)).resolves.toBeNull()
  })

  // 发布与回滚期间新旧构建共用一个 Redis。键里的形状版本让两边互不读对方的条目: 这一版不读
  // 前几版的键, 前几版也读不到这一版写下的 —— 否则回滚之后旧构建会把缺字段的用户交给旧页面
  // (s2 的页面还从用户状态里读外链跳转的三项, 更早的读 dailyUploadLimit), 刷新也还是同一条
  it.each([
    ['不带形状版本的', (tail: string) => `session:user:${tail}`],
    ['s2 的', (tail: string) => `session:user:s2:${tail}`]
  ])('读写的键带形状版本 s3, 与%s键不是同一个', async (_name, keyOf) => {
    const scope = await getUserSessionCacheScope(uid)
    const previousBuildKey = keyOf(
      `${scope.generation}:${scope.version}:${uid}`
    )

    await setCachedUserSession(uid, userState, scope)

    expect(kvStore.has(previousBuildKey)).toBe(false)
    expect([...kvStore.keys()]).toContain(
      `session:user:s3:${scope.generation}:${scope.version}:${uid}`
    )

    kvStore.clear()
    kvStore.set(previousBuildKey, JSON.stringify(userState))
    await expect(getCachedUserSession(uid, scope)).resolves.toBeNull()
  })

  it.each([
    ['只有 used', { used: 1 }],
    ['只有 limit', { limit: 5120 }],
    ['不是对象', 12.5],
    ['null', null]
  ])(
    'dailyUploadMb 不完整 (%s) 也当作未命中',
    async (_label, dailyUploadMb) => {
      const scope = await getUserSessionCacheScope(uid)
      await setCachedUserSession(
        uid,
        { ...userState, dailyUploadMb } as unknown as UserState,
        scope
      )

      await expect(getCachedUserSession(uid, scope)).resolves.toBeNull()
    }
  )
})
