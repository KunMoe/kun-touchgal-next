import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// kunRoute 的会话门走真实接线: verifyHeaderCookie → server/viewer → server/auth/session,
// 底下是内存 Redis 假件与一个极小的 prisma 假件。同目录的 kunRoute.test.ts 把这条链整个 mock 掉,
// 这里钉住的是接线本身: kunRoute 读到的会话结论与 verifyHeaderCookie 解析的是同一个请求的同一份

const redis = await vi.hoisted(async () =>
  (await import('~/server/auth/__tests__/_redisFake')).createRedisFake()
)

const { findUniqueMock } = vi.hoisted(() => ({ findUniqueMock: vi.fn() }))

vi.mock('~/lib/redis', () => redis.module)
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user: { first: findUniqueMock }
  })
)
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import {
  mintKunSessionToken,
  resolveKunSiteSession
} from '~/server/auth/session'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { GET as GET_2FA_STATUS } from '~/app/api/user/setting/2fa/status/route'
import { kunLog } from '~/lib/log.server'

const UID = 7
const AUTH_COOKIE = 'kun-touchgal-token'

const seen: (number | null)[] = []

const USER_ROUTE = kunRoute.post({
  auth: 'user',
  handler: ({ actor }) => {
    seen.push(actor.uid)
    return { uid: actor.uid }
  }
})

const OPTIONAL_ROUTE = kunRoute.get({
  auth: 'optional',
  handler: ({ actor }) => {
    seen.push(actor?.uid ?? null)
    return { uid: actor?.uid ?? null }
  }
})

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const login = async () => {
  const token = (await mintKunSessionToken(UID)).token
  await flush()
  return token
}

const request = (token?: string, method = 'POST') =>
  new NextRequest('http://localhost/api/probe', {
    method,
    headers: token ? { cookie: `${AUTH_COOKIE}=${token}` } : {}
  })

const isStillValid = async (token: string) =>
  (await resolveKunSiteSession(token)).kind === 'authenticated'

beforeEach(() => {
  redis.reset()
  seen.length = 0
  vi.mocked(kunLog).mockClear()
  findUniqueMock.mockReset()
  findUniqueMock.mockImplementation(
    async (args: { where: { id: number } }) => ({
      id: args.where.id,
      name: 'kun',
      role: 1,
      status: 0,
      blocked_tag_ids: [],
      // 2FA 状态入口读的三列 (假件不看 select, 同一行两处都用)
      enable_2fa: true,
      two_factor_secret: 'sealed',
      two_factor_backup: ['a', 'b']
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

describe("kunRoute auth: 'user' 的会话门 (真实接线)", () => {
  it('会话有效: handler 拿到 actor', async () => {
    const response = await USER_ROUTE(request(await login()))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ uid: UID })
    expect(seen).toEqual([UID])
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 200 的「用户未登录」是业务错误, 只出自正面证据; 没带 cookie 不必问 Redis
  it('没带 cookie: 200 的「用户未登录」, 不问 Redis', async () => {
    const response = await USER_ROUTE(request())

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('用户未登录')
    expect(seen).toEqual([])
    expect(redis.calls).toEqual([])
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('会话已吊销: 200 的「用户未登录」', async () => {
    const token = await login()
    redis.reset()

    const response = await USER_ROUTE(request(token))

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('用户未登录')
    expect(seen).toEqual([])
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 「未登录」只能出自正面证据 (T60): 没拿到 Redis 的答复时会话还在, 回 503。客户端把非 2xx
  // 当作请求没有得到应答, 不把它当成处理器给出的否定
  it('读 Redis 失败: 503, 不进 handler, 记一条日志, 会话还在', async () => {
    const token = await login()
    const error = new Error('redis down')
    redis.failNext('getKvs', error)

    const response = await USER_ROUTE(request(token))

    expect(response.status).toBe(503)
    expect(await response.json()).toBe('会话服务暂时不可用')
    expect(seen).toEqual([])
    expect(kunLog).toHaveBeenCalledTimes(1)
    expect(kunLog).toHaveBeenCalledWith(
      'auth.session_unavailable',
      { source: 'route' },
      error
    )
    expect(await isStillValid(token)).toBe(true)
  })

  it('读 user 行失败: 503, 不进 handler', async () => {
    const token = await login()
    findUniqueMock.mockRejectedValueOnce(new Error('db down'))

    const response = await USER_ROUTE(request(token))

    expect(response.status).toBe(503)
    expect(await response.json()).toBe('会话服务暂时不可用')
    expect(seen).toEqual([])
  })

  it('不可用时一个请求也只解析一次会话', async () => {
    const token = await login()
    redis.calls.length = 0
    redis.failNext('getKvs')

    await USER_ROUTE(request(token))

    expect(redis.callNames()).toEqual(['getKvs'])
  })

  // 三态按位置判定: 验签在读 Redis 之前, 不成立的令牌在故障期间照样是「未登录」
  it('验签不过的令牌在 Redis 故障期间仍是 200 的「用户未登录」, 不问 Redis', async () => {
    redis.failNext('getKvs')

    const response = await USER_ROUTE(request('forged.token.value'))

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('用户未登录')
    expect(redis.calls).toEqual([])
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('会话服务恢复后照常放行', async () => {
    const token = await login()
    redis.failNext('getKvs')
    expect((await USER_ROUTE(request(token))).status).toBe(503)

    const response = await USER_ROUTE(request(token))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ uid: UID })
    expect(seen).toEqual([UID])
  })
})

describe("kunRoute auth: 'optional' 的会话门 (真实接线)", () => {
  it('会话有效: handler 拿到 actor', async () => {
    const response = await OPTIONAL_ROUTE(request(await login(), 'GET'))

    expect(await response.json()).toEqual({ uid: UID })
  })

  // 不可用永远换不来授权, 也不挡住对游客开放的入口: 按游客放行, 不回 503
  it('读 Redis 失败: 按游客放行, 不回 503, 不记路由一侧的日志', async () => {
    const token = await login()
    redis.failNext('getKvs')

    const response = await OPTIONAL_ROUTE(request(token, 'GET'))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ uid: null })
    expect(seen).toEqual([null])
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 拿游客的答案回答「访客本人的事实」的 optional 入口 (真实的 2FA 状态路由): handler 里问得到
  // 同一个请求的会话结论, 不可用时不拿游客那句「未启用」作答
  it('2FA 状态: 不可用回 503, 游客回固定的「未启用」, 已登录回账号的状态', async () => {
    const token = await login()
    const error = new Error('redis down')
    redis.failNext('getKvs', error)

    const unavailable = await GET_2FA_STATUS(request(token, 'GET'))

    expect(unavailable.status).toBe(503)
    expect(await unavailable.json()).toBe('会话服务暂时不可用')
    expect(kunLog).toHaveBeenCalledWith(
      'auth.session_unavailable',
      { source: 'route' },
      error
    )

    const guest = await GET_2FA_STATUS(request(undefined, 'GET'))
    expect(guest.status).toBe(200)
    expect(await guest.json()).toEqual({
      enabled: false,
      hasSecret: false,
      backupCodeLength: 0
    })

    const signedIn = await GET_2FA_STATUS(request(token, 'GET'))
    expect(await signedIn.json()).toEqual({
      enabled: true,
      hasSecret: true,
      backupCodeLength: 2
    })
  })
})
