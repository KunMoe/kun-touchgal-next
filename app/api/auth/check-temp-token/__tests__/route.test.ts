import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import jwt from 'jsonwebtoken'
import { NextRequest } from 'next/server'

const { isActiveMock } = vi.hoisted(() => ({ isActiveMock: vi.fn() }))

vi.mock('~/app/api/auth/_twoFactorChallenge', () => ({
  isTwoFactorChallengeActive: isActiveMock
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { GET } from '~/app/api/auth/check-temp-token/route'
import { kunLog } from '~/lib/log.server'

const SECRET = 'jwt-test-secret'
const TEMP_COOKIE = 'kun-galgame-patch-moe-2fa-token'

const tempToken = (claims: Record<string, unknown> = {}) =>
  jwt.sign({ id: 7, jti: 'challenge-1', require2FA: true, ...claims }, SECRET, {
    expiresIn: 600
  })

const request = (token?: string) =>
  new NextRequest('http://localhost/api/auth/check-temp-token', {
    headers: token ? { cookie: `${TEMP_COOKIE}=${token}` } : {}
  })

beforeEach(() => {
  isActiveMock.mockReset()
  isActiveMock.mockResolvedValue(true)
  vi.mocked(kunLog).mockClear()
  vi.stubEnv('JWT_SECRET', SECRET)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

// 登录第二步 (components/login/2FA.tsx) 把 200 的字符串一律当成「临时令牌无效」、退回登录页;
// 只有请求没得到 2xx 应答时才留在原地。所以这三句否定都必须出自正面证据, 状态码 200 是承重的
describe('GET /api/auth/check-temp-token', () => {
  it('returns the payload of a live challenge', async () => {
    const response = await GET(request(tempToken()))

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      id: 7,
      jti: 'challenge-1',
      require2FA: true
    })
    expect(isActiveMock).toHaveBeenCalledWith('challenge-1', 7)
  })

  it('answers 200 未找到临时令牌 without a cookie and does not ask Redis', async () => {
    const response = await GET(request())

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('未找到临时令牌')
    expect(isActiveMock).not.toHaveBeenCalled()
  })

  it('answers 200 已过期 for a token that does not verify and does not ask Redis', async () => {
    const response = await GET(request('forged.token.value'))

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('2FA 临时令牌已过期, 时效为 10 分钟')
    expect(isActiveMock).not.toHaveBeenCalled()
  })

  it('answers 200 已失效 when the challenge is gone', async () => {
    isActiveMock.mockResolvedValue(false)

    const response = await GET(request(tempToken()))

    expect(response.status).toBe(200)
    expect(await response.json()).toBe('2FA 临时令牌已失效, 请重新登录')
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 没问到 challenge 还在不在不是「令牌无效」: 回 200 的字符串会把刚过密码与人机验证的人弹回登录页
  it('answers 503 when the challenge cannot be read, not a verdict on the token', async () => {
    const error = new Error('redis down')
    isActiveMock.mockRejectedValue(error)

    const response = await GET(request(tempToken()))

    expect(response.status).toBe(503)
    expect(await response.json()).toBe('2FA 验证服务暂不可用, 请稍后重试')
    expect(kunLog).toHaveBeenCalledWith(
      'auth.dependency_failed',
      { stage: '2fa_challenge_check' },
      error
    )
  })
})
