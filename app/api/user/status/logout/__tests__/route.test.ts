import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import jwt from 'jsonwebtoken'
import { NextRequest } from 'next/server'

// POST /api/user/status/logout over the real session module and the in-memory Redis fake. The
// route verifies the cookie signature itself and never resolves the session; the tiny prisma fake
// only serves the assertions that ask whether a session is still valid afterwards.

const redis = await vi.hoisted(async () =>
  (await import('~/server/auth/__tests__/_redisFake')).createRedisFake()
)

const { cookieDeletes, findUniqueMock } = vi.hoisted(() => ({
  cookieDeletes: [] as string[],
  findUniqueMock: vi.fn()
}))

vi.mock('~/lib/redis', () => redis.module)
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user: { first: findUniqueMock }
  })
)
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
const AUTH_COOKIE = 'kun-touchgal-token'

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

    expect(await response.json()).toEqual({
      message: '退出登录成功',
      revokeConfirmed: true
    })
    expect(cookieDeletes).toEqual([AUTH_COOKIE])
    await expect(verifyKunTokenPayload(current)).resolves.toBeNull()
    expect(await verifyKunTokenPayload(other)).not.toBeNull()
    expect(redis.members(`access:sessions:${UID}`)).toHaveLength(1)
    // the per-user session-cache version is not rotated by a single-session logout
    expect(redis.get(`session:user:version:${UID}`)).toBe(version)
  })

  // 200 是承重的: 客户端把非 2xx 当作请求没有得到应答、保留登录态, 这条答复要让它完成本地登出
  it('returns 用户未登录 without a cookie: nothing to clear, Redis is not asked', async () => {
    const response = await POST(request())

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('用户未登录')
    expect(cookieDeletes).toEqual([])
    expect(redis.calls).toEqual([])
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 验签在读 Redis 之前: 不成立的令牌在故障期间照样是「未登录」。带来的 cookie 清掉
  it('returns 用户未登录 for a token that does not verify, even while Redis is down, and clears it', async () => {
    redis.failNext('delKvsAndRemoveKvSetMembersIfKvEquals')

    const response = await POST(request('forged.token.value'))

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('用户未登录')
    expect(cookieDeletes).toEqual([AUTH_COOKIE])
    expect(redis.calls).toEqual([])
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('returns 用户未登录 for an expired token and clears it', async () => {
    const expired = jwt.sign(
      { uid: UID, jti: 'expired-session', name: 'kun', role: 1 },
      'jwt-test-secret',
      { issuer: 'kun-test-iss', audience: 'kun-test-aud', expiresIn: -60 }
    )

    const response = await POST(request(expired))

    expect(await response.json()).toBe('用户未登录')
    expect(cookieDeletes).toEqual([AUTH_COOKIE])
    expect(redis.calls).toEqual([])
  })

  // 游客入口: 吊销哪个会话只认签名。别的密钥签出来的令牌写着别人的 uid 与 jti, 也动不了那个会话
  it('does not revoke the session named by a token signed with another secret', async () => {
    const current = await login()
    const { uid, jti } = jwt.decode(current) as { uid: number; jti: string }
    const forged = jwt.sign(
      { uid, jti, name: 'kun', role: 1 },
      'not-the-secret',
      {
        issuer: 'kun-test-iss',
        audience: 'kun-test-aud',
        expiresIn: 3600
      }
    )
    redis.calls.length = 0

    const response = await POST(request(forged))

    expect(await response.json()).toBe('用户未登录')
    expect(redis.calls).toEqual([])
    expect(await verifyKunTokenPayload(current)).not.toBeNull()
  })

  // 同一个会话重签之后 (改邮箱、开关两步验证、退出其它设备: jti 不变, 换一张令牌), 旧令牌验签
  // 仍然成立, 但已经不能认证: 也不能拿它把重签之后的会话踢掉
  it('does not revoke a session whose stored token is no longer the one presented', async () => {
    const stale = await login()
    const { jti } = jwt.decode(stale) as { jti: string }
    const tokenKey = `access:token:${UID}:${jti}`
    await redis.module.replaceKvIfExists(tokenKey, 'the-reissued-token', 3600)

    const response = await POST(request(stale))

    expect(await response.json()).toEqual({
      message: '退出登录成功',
      revokeConfirmed: true
    })
    expect(cookieDeletes).toEqual([AUTH_COOKIE])
    expect(redis.get(tokenKey)).toBe('the-reissued-token')
    expect(redis.members(`access:sessions:${UID}`)).toEqual([jti])
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 签名成立而会话已被吊销 (别处踢掉、改密、封禁): 没有可吊销的, 这张没用的 cookie 照样清掉
  it('clears a cookie whose session is already revoked', async () => {
    const current = await login()
    await POST(request(current))
    cookieDeletes.length = 0

    const response = await POST(request(current))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      message: '退出登录成功',
      revokeConfirmed: true
    })
    expect(cookieDeletes).toEqual([AUTH_COOKIE])
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 登出不经会话解析: 会话服务不可用时这台设备也要退得出去 (与依赖方登出 lib/oidc/siteLogout.ts
  // 同一个取舍)。吊销这一步没得到答复要说出来 (revokeConfirmed: false) 并记日志
  it('still clears the cookie when the session cannot be revoked, says so and logs the failure', async () => {
    const current = await login()
    const error = new Error('redis down')
    redis.failNext('delKvsAndRemoveKvSetMembersIfKvEquals', error)

    const response = await POST(request(current))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      message: '退出登录成功',
      revokeConfirmed: false
    })
    expect(cookieDeletes).toEqual([AUTH_COOKIE])
    expect(kunLog).toHaveBeenCalledTimes(1)
    expect(kunLog).toHaveBeenCalledWith(
      'auth.session_revoke_failed',
      { reason: 'logout', uid: UID },
      error
    )
    expect(await verifyKunTokenPayload(current)).not.toBeNull()
  })

  it('does not resolve the session: no user row read, one compare-and-delete in Redis', async () => {
    const current = await login()
    redis.calls.length = 0
    findUniqueMock.mockClear()

    await POST(request(current))

    expect(findUniqueMock).not.toHaveBeenCalled()
    expect(redis.callNames()).toEqual(['delKvsAndRemoveKvSetMembersIfKvEquals'])
  })

  // 库不可用时会话解析给不出结论 (auth: 'user' 的入口回 503), 登出不读库, 不受影响
  it('logs out while the user row cannot be read', async () => {
    const current = await login()
    findUniqueMock.mockRejectedValue(new Error('db down'))

    const response = await POST(request(current))

    expect(await response.json()).toEqual({
      message: '退出登录成功',
      revokeConfirmed: true
    })
    expect(cookieDeletes).toEqual([AUTH_COOKIE])
    expect(redis.members(`access:sessions:${UID}`)).toHaveLength(0)
  })
})
