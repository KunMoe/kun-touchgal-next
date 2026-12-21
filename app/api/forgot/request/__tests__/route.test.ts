import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// 找回密码的发信冷却: 内存 Redis 替身上的顺序与键; 原子性由同目录的 route.redis.test.ts 在真 Redis 上守护

const redis = await vi.hoisted(async () =>
  (await import('~/server/auth/__tests__/_redisFake')).createRedisFake()
)
const { findUserMock, sendKunEmailMock } = vi.hoisted(() => ({
  findUserMock: vi.fn(),
  sendKunEmailMock: vi.fn()
}))

vi.mock('~/lib/redis', () => redis.module)
vi.mock('~/server/identity/lookup', () => ({
  findUserByEmailForReset: findUserMock
}))
vi.mock('~/server/mail/sendKunEmail', () => ({
  sendKunEmail: sendKunEmailMock
}))

import { generateCaptchaVerifyToken } from '~/app/api/utils/verifyKunCaptcha'
import { POST } from '~/app/api/forgot/request/route'

const IP = '203.0.113.8'
const OTHER_IP = '203.0.113.9'
// 库里存的是注册时的大小写
const USER = { id: 7, email: 'Someone@Example.com' }
const COOLDOWN = '您发送邮件的频率太快了, 请 60 秒后重试'
const IP_KEY = `limit:ip:${IP}`
const EMAIL_KEY = 'limit:email:someone@example.com'

const request = async (email: string, ip = IP) => {
  const captcha = generateCaptchaVerifyToken()
  redis.put(`captcha:verify:${captcha}`, '1', 60)
  const response = await POST(
    new NextRequest('http://localhost/api/forgot/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-real-ip': ip },
      body: JSON.stringify({ email, captcha })
    })
  )
  return response.json()
}

const resetKeys = () =>
  redis.keys().filter((key) => key.startsWith('forgot:reset:'))

beforeEach(() => {
  redis.reset()
  vi.resetAllMocks()
  findUserMock.mockImplementation(async (email: string) =>
    email.toLowerCase() === USER.email.toLowerCase() ? USER : null
  )
  sendKunEmailMock.mockResolvedValue(undefined)
})

describe('POST /api/forgot/request', () => {
  it('发一封带重置链接的邮件, 收件人是库里存的邮箱, 链接里的令牌对应这个账号', async () => {
    expect(await request('someone@example.com')).toEqual({})

    const [[payload]] = sendKunEmailMock.mock.calls
    expect(payload.to).toEqual([USER.email])
    const [key, ...rest] = resetKeys()
    expect(rest).toEqual([])
    expect(JSON.parse(redis.get(key)!)).toEqual({ uid: 7, email: USER.email })
    expect(redis.ttl(key)).toBe(30 * 60)
    const link = `/auth/forgot/reset?token=${key.slice('forgot:reset:'.length)}`
    expect(payload.html_body).toContain(link)
    expect(payload.plain_body).toContain(link)
  })

  it('冷却各占一个键: 先 IP 后邮箱, 邮箱的键取小写, 都在令牌写入之前', async () => {
    await request('someone@example.com')

    expect(
      redis.calls
        .filter(({ fn }) => fn === 'setKvIfAbsent')
        .map(({ args }) => args)
    ).toEqual([
      [IP_KEY, '1', 60],
      [EMAIL_KEY, '1', 60]
    ])
    expect(redis.callNames()).toEqual([
      'takeKv',
      'setKvIfAbsent',
      'setKvIfAbsent',
      'setKv'
    ])
  })

  it('IP 还在冷却: 不查人, 不碰邮箱的冷却, 不发信', async () => {
    redis.put(IP_KEY, '1', 60)

    expect(await request(USER.email)).toBe(COOLDOWN)

    expect(findUserMock).not.toHaveBeenCalled()
    expect(redis.has(EMAIL_KEY)).toBe(false)
    expect(resetKeys()).toEqual([])
    expect(sendKunEmailMock).not.toHaveBeenCalled()
  })

  it('邮箱还在冷却 (不分大小写): 不铸令牌, 不发信', async () => {
    redis.put(EMAIL_KEY, '1', 60)

    expect(await request(USER.email)).toBe(COOLDOWN)

    expect(resetKeys()).toEqual([])
    expect(sendKunEmailMock).not.toHaveBeenCalled()
  })

  it('没有这个账号: 照样回成功、占住 IP 的冷却, 不拿交进来的邮箱写键', async () => {
    expect(await request('nobody@example.com')).toEqual({})

    expect(redis.keys()).toEqual([IP_KEY])
    expect(redis.ttl(IP_KEY)).toBe(60)
    expect(sendKunEmailMock).not.toHaveBeenCalled()
    expect(await request('nobody@example.com')).toBe(COOLDOWN)
  })

  it('人机验证没过: 不占冷却', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/forgot/request', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': IP },
        body: JSON.stringify({
          email: USER.email,
          captcha: generateCaptchaVerifyToken()
        })
      })
    )

    expect(await response.json()).toBe('人机验证无效, 请完成人机验证')
    expect(redis.keys()).toEqual([])
    expect(findUserMock).not.toHaveBeenCalled()
  })

  it('同一个 IP 同时到达的请求只有一个往下走', async () => {
    const results = await Promise.all(
      Array.from({ length: 30 }, () => request(USER.email))
    )

    expect(results.filter((result) => result === COOLDOWN)).toHaveLength(29)
    expect(findUserMock).toHaveBeenCalledTimes(1)
    expect(sendKunEmailMock).toHaveBeenCalledTimes(1)
  })

  it('不同 IP 同时为同一个邮箱请求, 只发一封', async () => {
    const results = await Promise.all([
      request(USER.email, IP),
      request(USER.email.toLowerCase(), OTHER_IP)
    ])

    expect(results.filter((result) => result === COOLDOWN)).toHaveLength(1)
    expect(resetKeys()).toHaveLength(1)
    expect(sendKunEmailMock).toHaveBeenCalledTimes(1)
  })
})
