import { createHash } from 'crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  setKvMock,
  setKvIfAbsentMock,
  reserveAttemptMock,
  kunLogMock,
  sendKunEmailMock,
  cookieSetMock,
  cookieGetMock
} = vi.hoisted(() => ({
  setKvMock: vi.fn(),
  setKvIfAbsentMock: vi.fn(),
  reserveAttemptMock: vi.fn(),
  kunLogMock: vi.fn(),
  sendKunEmailMock: vi.fn(),
  cookieSetMock: vi.fn(),
  cookieGetMock: vi.fn()
}))

vi.mock('~/lib/redis', () => ({
  setKv: setKvMock,
  setKvIfAbsent: setKvIfAbsentMock
}))
vi.mock('~/server/auth/attemptBudget', () => ({
  reserveAttempt: reserveAttemptMock
}))
vi.mock('~/lib/log.server', () => ({ kunLog: kunLogMock }))
vi.mock('~/app/api/utils/sendKunEmail', () => ({
  sendKunEmail: sendKunEmailMock
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({ set: cookieSetMock, get: cookieGetMock })
}))

import { kunMoyuMoe } from '~/config/moyu-moe'
import { sendVerificationCodeEmail } from '~/app/api/utils/sendVerificationCodeEmail'

const EMAIL = 'Someone@Example.com'
const IP = '203.0.113.8'
const headers = new Headers({ 'x-real-ip': IP })
const COOLDOWN = '您发送邮件的频率太快了, 请 60 秒后重试'
const DAILY = '该邮箱今天请求验证码的次数已达上限, 请明天再试'
const UNAVAILABLE = '验证服务暂不可用, 请稍后重试'
// 注册与改邮箱两个发码入口
const TYPES = ['register', 'reset'] as const

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex')

// 冷却的键 (SET NX 占到的) 与各自的结果
let taken: Set<string>

const storedCode = () =>
  setKvMock.mock.calls.find(([key]) => key === EMAIL)?.[1] as string

describe('sendVerificationCodeEmail', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    taken = new Set()
    setKvMock.mockResolvedValue(undefined)
    setKvIfAbsentMock.mockImplementation(async (key: string) => {
      if (taken.has(key)) {
        return false
      }
      taken.add(key)
      return true
    })
    reserveAttemptMock.mockResolvedValue({ allowed: true, remaining: [9] })
    sendKunEmailMock.mockResolvedValue(undefined)
    // 浏览器带着的 cookie: 上一次发码种下的那个
    cookieGetMock.mockImplementation((name: string) => {
      const last = cookieSetMock.mock.calls.findLast(([set]) => set === name)
      return last ? { name, value: last[1] as string } : undefined
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('主题、HTML 正文与纯文本正文里是存进 Redis 的同一个验证码', async () => {
    await sendVerificationCodeEmail(headers, EMAIL, 'register')

    const code = storedCode()
    expect(code).toMatch(/^\d{6}$/)
    // 验证码自己的键是原样的邮箱, 有效期十分钟
    expect(setKvMock).toHaveBeenCalledWith(EMAIL, code, 600)

    const [payload] = sendKunEmailMock.mock.calls[0]
    expect(payload.to).toEqual([EMAIL])
    expect(payload.subject).toBe(
      `${code} 是您的 ${kunMoyuMoe.titleShort} 验证码`
    )
    expect(payload.html_body).toContain(code)
    expect(payload.plain_body).toContain(code)
  })

  it('验证码是 6 位纯数字, 不足 6 位的补前导 0', async () => {
    for (let i = 0; i < 200; i++) {
      taken.clear()
      await sendVerificationCodeEmail(headers, EMAIL, 'register')
    }

    const codes = setKvMock.mock.calls
      .filter(([key]) => key === EMAIL)
      .map(([, code]) => code as string)
    expect(codes).toHaveLength(200)
    expect(codes.filter((code) => !/^\d{6}$/.test(code))).toEqual([])
    // 首位十个数字都出现: 没有 0 说明没补位, 只有 0 说明取值的上界少写了一位
    expect(new Set(codes.map((code) => code[0])).size).toBe(10)
  })

  it('冷却各占一个键: 先 IP 后邮箱, 邮箱的键取小写, 值里不带验证码', async () => {
    await sendVerificationCodeEmail(headers, EMAIL, 'register')

    expect(setKvIfAbsentMock.mock.calls).toEqual([
      [`limit:ip:${IP}`, '1', 60],
      ['limit:email:someone@example.com', '1', 60]
    ])
  })

  it.each([
    ['这个 IP', `limit:ip:${IP}`],
    ['这个邮箱 (不分大小写)', 'limit:email:someone@example.com']
  ])('%s还在冷却: 不发信, 不换验证码, 不动 cookie', async (_, key) => {
    taken.add(key)

    const result = await sendVerificationCodeEmail(headers, EMAIL, 'reset')

    expect(result).toBe(COOLDOWN)
    expect(setKvMock).not.toHaveBeenCalled()
    expect(cookieSetMock).not.toHaveBeenCalled()
    expect(sendKunEmailMock).not.toHaveBeenCalled()
    // 还在冷却里的请求不占当天的名额
    expect(reserveAttemptMock).not.toHaveBeenCalled()
  })

  it('IP 还在冷却时不去占邮箱的冷却', async () => {
    taken.add(`limit:ip:${IP}`)

    await sendVerificationCodeEmail(headers, EMAIL, 'register')

    expect(setKvIfAbsentMock).toHaveBeenCalledTimes(1)
    expect(taken.has('limit:email:someone@example.com')).toBe(false)
  })

  it('同时到达的请求只有一个发得出去', async () => {
    const results = await Promise.all(
      Array.from({ length: 30 }, () =>
        sendVerificationCodeEmail(headers, EMAIL, 'register')
      )
    )

    expect(results.filter((result) => result === COOLDOWN)).toHaveLength(29)
    expect(sendKunEmailMock).toHaveBeenCalledTimes(1)
    expect(reserveAttemptMock).toHaveBeenCalledTimes(1)
  })

  it('每个信箱每个站点日 10 个码: 键带站点日与小写邮箱的摘要, 不带 guard, 排在冷却之后、验证码生效之前', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 站点日按 UTC+8 算: 这一刻是 12-05 的最后一毫秒, 下一毫秒就是 12-06
    vi.setSystemTime(new Date('2026-12-05T15:59:59.999Z'))
    await sendVerificationCodeEmail(headers, EMAIL, 'register')
    vi.setSystemTime(new Date('2026-12-05T16:00:00.000Z'))
    taken.clear()
    await sendVerificationCodeEmail(headers, EMAIL, 'reset')

    expect(reserveAttemptMock.mock.calls).toEqual([
      [
        [
          {
            key: `auth:email-code:sends:20261205:${sha256('someone@example.com')}`,
            limit: 10,
            windowSeconds: 24 * 60 * 60
          }
        ]
      ],
      [
        [
          {
            key: `auth:email-code:sends:20261206:${sha256('someone@example.com')}`,
            limit: 10,
            windowSeconds: 24 * 60 * 60
          }
        ]
      ]
    ])

    const [, emailCooldown] = setKvIfAbsentMock.mock.invocationCallOrder
    const [reserved] = reserveAttemptMock.mock.invocationCallOrder
    const [ownerWritten] = setKvMock.mock.invocationCallOrder
    expect(emailCooldown).toBeLessThan(reserved)
    expect(reserved).toBeLessThan(ownerWritten)
  })

  it.each(TYPES)(
    '当天的名额用完 (%s): 不发信, 不换验证码, 不动 cookie',
    async (type) => {
      reserveAttemptMock.mockResolvedValue({
        allowed: false,
        reason: 'exhausted',
        dimension: `auth:email-code:sends:20261205:${sha256('someone@example.com')}`
      })

      const result = await sendVerificationCodeEmail(headers, EMAIL, type)

      expect(result).toBe(DAILY)
      expect(setKvMock).not.toHaveBeenCalled()
      expect(cookieSetMock).not.toHaveBeenCalled()
      expect(sendKunEmailMock).not.toHaveBeenCalled()
    }
  )

  it.each(TYPES)(
    '名额数不了 (%s, 计数出错): 不发码, 记一条依赖失败',
    async (type) => {
      const error = new Error('redis down')
      reserveAttemptMock.mockRejectedValue(error)

      const result = await sendVerificationCodeEmail(headers, EMAIL, type)

      expect(result).toBe(UNAVAILABLE)
      expect(setKvMock).not.toHaveBeenCalled()
      expect(cookieSetMock).not.toHaveBeenCalled()
      expect(sendKunEmailMock).not.toHaveBeenCalled()
      expect(kunLogMock).toHaveBeenCalledWith(
        'auth.dependency_failed',
        { stage: 'email_code_send_reserve' },
        error
      )
    }
  )

  it('把验证码绑到这个浏览器: 种一个 HttpOnly 的随机值, Redis 里只记它的摘要, 先于验证码写入', async () => {
    await sendVerificationCodeEmail(headers, EMAIL, 'register')
    taken.clear()
    await sendVerificationCodeEmail(headers, EMAIL, 'register')

    const [[name, token, options], [, secondToken]] = cookieSetMock.mock
      .calls as [string, string, Record<string, unknown>][]
    expect(name).toBe('kun-galgame-patch-moe-email-code-token')
    expect(token).toMatch(/^[\w-]{43}$/)
    expect(options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 600
    })
    // 浏览器已经带着上一次的值: 照样换一个新的, 不沿用
    expect(cookieGetMock('kun-galgame-patch-moe-email-code-token')).toEqual({
      name,
      value: secondToken
    })
    expect(secondToken).not.toBe(token)

    const [ownerCall, codeCall] = setKvMock.mock.calls
    const code = codeCall[1] as string
    expect(ownerCall).toEqual([
      `auth:email-code:owner:${sha256(`${EMAIL}\n${code}`)}`,
      sha256(token),
      600
    ])
    expect(codeCall).toEqual([EMAIL, code, 600])
  })
})
