import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Characterization of POST /api/user/status/logout. Real auth chain (verifyHeaderCookie →
// server/viewer → jwt) over the in-memory Redis fake; the user row comes from a tiny prisma fake.

const redis = await vi.hoisted(async () =>
  (await import('~/server/auth/__tests__/_redisFake')).createRedisFake()
)

const { cookieDeletes, findUniqueMock } = vi.hoisted(() => ({
  cookieDeletes: [] as string[],
  findUniqueMock: vi.fn()
}))

vi.mock('~/lib/redis', () => redis.module)
vi.mock('~/prisma/index', () => ({
  prisma: { user: { findUnique: findUniqueMock } }
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    delete: (name: string) => {
      cookieDeletes.push(name)
    }
  })
}))

import {
  mintKunSessionToken,
  resolveKunSiteSession
} from '~/server/auth/session'
import { POST } from '~/app/api/user/status/logout/route'
import { kunLog } from '~/lib/log.server'

// 会话仍然有效 (没被吊销): 经唯一的解析器判定
const verifyKunTokenPayload = async (token: string) => {
  const session = await resolveKunSiteSession(token)
  return session.kind === 'authenticated' ? session.payload : null
}

const UID = 7
const AUTH_COOKIE = 'kun-galgame-patch-moe-token'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const login = async () => {
  const token = (await mintKunSessionToken(UID)).token
  await flush()
  return token
}

const request = (token?: string) =>
  new NextRequest('http://localhost/api/user/status/logout', {
    method: 'POST',
    headers: token ? { cookie: `${AUTH_COOKIE}=${token}` } : {}
  })

beforeEach(() => {
  redis.reset()
  cookieDeletes.length = 0
  vi.mocked(kunLog).mockClear()
  findUniqueMock.mockReset()
  findUniqueMock.mockImplementation(
    async (args: { where: { id: number } }) => ({
      id: args.where.id,
      name: 'kun',
      role: 1,
      status: 0,
      blocked_tag_ids: []
    })
  )
  vi.stubEnv('JWT_SECRET', 'jwt-test-secret')
  vi.stubEnv('JWT_ISS', 'kun-test-iss')
  vi.stubEnv('JWT_AUD', 'kun-test-aud')
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('POST /api/user/status/logout', () => {
  it('deletes only the current session and the auth cookie', async () => {
    const current = await login()
    const other = await login()
    const version = redis.get(`session:user:version:${UID}`)

    const response = await POST(request(current))

    expect(await response.json()).toEqual({ message: '退出登录成功' })
    expect(cookieDeletes).toEqual([AUTH_COOKIE])
    await expect(verifyKunTokenPayload(current)).resolves.toBeNull()
    expect(await verifyKunTokenPayload(other)).not.toBeNull()
    expect(redis.members(`access:sessions:${UID}`)).toHaveLength(1)
    // the per-user session-cache version is not rotated by a single-session logout
    expect(redis.get(`session:user:version:${UID}`)).toBe(version)
  })

  // 200 是承重的: 客户端把非 2xx 当作请求没有得到应答、保留登录态, 这条答复要让它完成本地登出
  it('returns 用户未登录 without a session and leaves the cookie alone', async () => {
    const response = await POST(request())

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('用户未登录')
    expect(cookieDeletes).toEqual([])
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('[current] a cookie whose session is already revoked gets 用户未登录 and is not cleared', async () => {
    const current = await login()
    await POST(request(current))
    cookieDeletes.length = 0

    const response = await POST(request(current))

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('用户未登录')
    expect(cookieDeletes).toEqual([])
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 「未登录」只能出自正面证据 (T60): 没拿到 Redis 或库的答复时会话还在, 回 503, 客户端把非 2xx
  // 当作请求没有得到应答、保留登录态。回 200 的「用户未登录」会让它提示「已成功登出」
  it('answers 503 and keeps the session and the cookie when Redis cannot be read', async () => {
    const current = await login()
    const error = new Error('redis down')
    redis.failNext('getKvs', error)

    const response = await POST(request(current))

    expect(response.status).toBe(503)
    expect(await response.json()).toBe('会话服务暂时不可用')
    expect(cookieDeletes).toEqual([])
    expect(await verifyKunTokenPayload(current)).not.toBeNull()
    expect(kunLog).toHaveBeenCalledWith(
      'auth.session_unavailable',
      { source: 'route' },
      error
    )
  })

  it('resolves the session once per request even when it is unavailable', async () => {
    const current = await login()
    redis.calls.length = 0
    redis.failNext('getKvs')

    await POST(request(current))

    expect(redis.callNames()).toEqual(['getKvs'])
  })

  // 三态按位置判定: 验签在读 Redis 之前, 不成立的令牌在故障期间照样是「未登录」
  it('still answers 200 用户未登录 for a token that does not verify while Redis is down', async () => {
    redis.failNext('getKvs')

    const response = await POST(request('forged.token.value'))

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('用户未登录')
    expect(redis.calls).toEqual([])
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('answers 503 and keeps the session when the user row cannot be read', async () => {
    const current = await login()
    findUniqueMock.mockRejectedValueOnce(new Error('db down'))

    const response = await POST(request(current))

    expect(response.status).toBe(503)
    expect(cookieDeletes).toEqual([])
    expect(await verifyKunTokenPayload(current)).not.toBeNull()
  })

  it('logs out normally once the session service answers again', async () => {
    const current = await login()
    redis.failNext('getKvs')
    expect((await POST(request(current))).status).toBe(503)

    const response = await POST(request(current))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ message: '退出登录成功' })
    expect(cookieDeletes).toEqual([AUTH_COOKIE])
    await expect(verifyKunTokenPayload(current)).resolves.toBeNull()
  })
})
