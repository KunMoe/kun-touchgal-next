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
  getCachedAuthUser,
  getCachedUserSession,
  getUserSessionCacheScope,
  invalidateUserSession,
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
  blockedTagIds: [],
  enableRedirect: false,
  excludedDomains: [],
  delaySeconds: 0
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

  // 上线之前写入的条目最长再活一个 TTL: 原样交出去的话客户端拿到的用户没有 dailyUploadMb
  it('旧形状的条目 (dailyUploadLimit 是裸数字, 没有 dailyUploadMb) 当作未命中', async () => {
    const { dailyUploadMb, ...rest } = userState
    const legacy = { ...rest, dailyImageLimit: 0, dailyUploadLimit: 12.5 }
    const scope = await getUserSessionCacheScope(uid)
    await setCachedUserSession(uid, legacy as unknown as UserState, scope)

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
