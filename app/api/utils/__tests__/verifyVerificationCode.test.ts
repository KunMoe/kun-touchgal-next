import { createHash } from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  getKvMock,
  reserveAttemptMock,
  settleSuccessMock,
  kunLogMock,
  cookieGetMock
} = vi.hoisted(() => ({
  getKvMock: vi.fn(),
  reserveAttemptMock: vi.fn(),
  settleSuccessMock: vi.fn(),
  kunLogMock: vi.fn(),
  cookieGetMock: vi.fn()
}))

vi.mock('~/lib/redis', () => ({ getKv: getKvMock }))
vi.mock('~/server/auth/attemptBudget', () => ({
  reserveAttempt: reserveAttemptMock,
  settleSuccess: settleSuccessMock
}))
vi.mock('~/lib/log.server', () => ({ kunLog: kunLogMock }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: cookieGetMock })
}))

import {
  EMAIL_CODE_MAX_ATTEMPTS,
  verifyVerificationCode
} from '~/app/api/utils/verifyVerificationCode'

const EMAIL = 'someone@example.com'
const CODE = '012345'
const WRONG = '999999'
const COOKIE = 'kun-galgame-patch-moe-email-code-token'
const TOKEN = 'this-browser-token'
const INVALID = { ok: false, message: '您的验证码无效, 请重新输入' }
const GONE = {
  ok: false,
  message: '验证码已失效, 请在当前浏览器重新发送验证码'
}
const EXHAUSTED = {
  ok: false,
  message: '验证码错误次数过多, 请重新发送验证码'
}
const UNAVAILABLE = { ok: false, message: '验证服务暂不可用, 请稍后重试' }

type Dim = {
  key: string
  limit: number
  windowSeconds: number
}
type Guard = { key: string; expected: string }

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex')

// Redis 里的键值 (验证码、归属记录)、各计数键的值、这个浏览器带着的 cookie
let kv: Map<string, string>
let counts: Map<string, number>
let browserToken: string | null

// 某个浏览器发起了一次发码: 验证码写在裸邮箱下, 归属记录按「邮箱 + 验证码」写它的摘要
const issue = (email: string, code: string, token = TOKEN) => {
  kv.set(email, code)
  kv.set(`auth:email-code:owner:${sha256(`${email}\n${code}`)}`, sha256(token))
}

const guess = (code: string, email = EMAIL) =>
  verifyVerificationCode(email, code)

const guessTimes = async (times: number, code: string) => {
  const results = []
  for (let i = 0; i < times; i++) {
    results.push(await guess(code))
  }
  return results
}

describe('verifyVerificationCode', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    kv = new Map()
    counts = new Map()
    browserToken = TOKEN
    issue(EMAIL, CODE)
    getKvMock.mockImplementation(async (key: string) => kv.get(key) ?? null)
    cookieGetMock.mockImplementation((name: string) =>
      name === COOKIE && browserToken !== null
        ? { name, value: browserToken }
        : undefined
    )
    // 预算的内存替身, 规则照脚本: guard 不在或换了值就不计数, 用完即拒且不再加。脚本本身由
    // verifyVerificationCode.redis.test.ts 在真 Redis 上守护
    reserveAttemptMock.mockImplementation(
      async ([dim]: Dim[], guard: Guard) => {
        const current = kv.get(guard.key)
        if (current === undefined) {
          return { allowed: false, reason: 'guard-missing' }
        }
        if (current !== guard.expected) {
          return { allowed: false, reason: 'guard-mismatch' }
        }
        const used = counts.get(dim.key) ?? 0
        if (used >= dim.limit) {
          return { allowed: false, reason: 'exhausted', dimension: dim.key }
        }
        counts.set(dim.key, used + 1)
        return { allowed: true, remaining: [dim.limit - used - 1] }
      }
    )
    settleSuccessMock.mockImplementation(async (dims: Dim[]) => {
      for (const dim of dims) {
        counts.delete(dim.key)
      }
      return true
    })
  })

  it('没有发过码: 已失效, 不预留', async () => {
    kv.clear()

    expect(await guess(CODE)).toEqual(GONE)
    expect(reserveAttemptMock).not.toHaveBeenCalled()
  })

  it('猜对: 通过, 计数清掉; 只比整串, 不当数比', async () => {
    expect(await guess(CODE)).toEqual({ ok: true })
    expect([...counts.keys()]).toEqual([])
    // 结算只交计数的键: 带上 guard 会把验证码一并删掉, 而验证码要留给路由在事情办成之后删
    expect(settleSuccessMock.mock.calls.map((args) => args.length)).toEqual([1])
    // 012345 与 12345 是两个码
    expect(await guess('12345')).toEqual(INVALID)
  })

  describe('只认发起这个码的浏览器', () => {
    it.each([
      ['别的浏览器 (cookie 的值对不上)', 'another-browser-token'],
      ['没带 cookie', null]
    ])(
      '%s: 猜对也回已失效, 不比对、不预留, 发起它的浏览器五次都还在',
      async (_, token) => {
        browserToken = token

        expect(await guessTimes(6, WRONG)).toEqual(Array(6).fill(GONE))
        expect(await guess(CODE)).toEqual(GONE)
        expect(reserveAttemptMock).not.toHaveBeenCalled()

        browserToken = TOKEN
        expect(await guessTimes(4, WRONG)).toEqual(Array(4).fill(INVALID))
        expect(await guess(CODE)).toEqual({ ok: true })
      }
    )

    it.each([
      ['带着别的 cookie', 'another-browser-token', 2],
      ['没带 cookie', null, 1]
    ])(
      '%s: 有码在等与没有发过码回同一句话, Redis 往返的次数也相同 (响应时间上分不出来)',
      async (_, token, reads) => {
        browserToken = token
        const pending = await guess(CODE)
        const readsWhenPending = getKvMock.mock.calls.length
        kv.clear()
        const nothing = await guess(CODE)
        const readsWhenNothing = getKvMock.mock.calls.length - readsWhenPending

        expect(pending).toEqual(nothing)
        expect(readsWhenPending).toBe(reads)
        expect(readsWhenNothing).toBe(reads)
      }
    )

    it('归属跟着码走: 别的浏览器重新发了码, 原来的浏览器就用不了', async () => {
      issue(EMAIL, '543210', 'another-browser-token')

      expect(await guess('543210')).toEqual(GONE)
      expect(reserveAttemptMock).not.toHaveBeenCalled()
    })

    it('没有归属记录的码 (旧构建发的, 或记录先过期) 谁也用不了', async () => {
      kv = new Map([[EMAIL, CODE]])

      expect(await guess(CODE)).toEqual(GONE)
      expect(reserveAttemptMock).not.toHaveBeenCalled()
    })
  })

  it('每个码五次: 第五次猜错直接说要重新发送, 之后猜对也不认', async () => {
    expect(EMAIL_CODE_MAX_ATTEMPTS).toBe(5)

    expect(await guessTimes(6, WRONG)).toEqual([
      INVALID,
      INVALID,
      INVALID,
      INVALID,
      EXHAUSTED,
      EXHAUSTED
    ])
    expect(await guess(CODE)).toEqual(EXHAUSTED)
    expect([...counts.values()]).toEqual([5])
    expect(settleSuccessMock).not.toHaveBeenCalled()
  })

  it('猜对把这个码此前的失败勾销: 同一个码可以再交', async () => {
    await guessTimes(4, WRONG)

    expect(await guess(CODE)).toEqual({ ok: true })
    expect(await guessTimes(4, WRONG)).toEqual([
      INVALID,
      INVALID,
      INVALID,
      INVALID
    ])
    expect(await guess(CODE)).toEqual({ ok: true })
  })

  it('重新发码就是一份新的计数', async () => {
    await guessTimes(5, WRONG)
    issue(EMAIL, '543210')

    expect(await guess(WRONG)).toEqual(INVALID)
    expect(await guess('543210')).toEqual({ ok: true })
  })

  it('预留带着读到的码当 guard; 计数的键按邮箱与码取摘要, 不带明文', async () => {
    await guess(WRONG)
    issue(EMAIL, '543210')
    await guess(WRONG)
    issue('other@example.com', '543210')
    await guess(WRONG, 'other@example.com')

    const calls = reserveAttemptMock.mock.calls as [Dim[], Guard][]
    expect(calls.map(([, guard]) => guard)).toEqual([
      { key: EMAIL, expected: CODE },
      { key: EMAIL, expected: '543210' },
      { key: 'other@example.com', expected: '543210' }
    ])
    for (const [dims] of calls) {
      expect(dims).toEqual([
        {
          key: expect.stringMatching(/^auth:email-code:attempts:[0-9a-f]{64}$/),
          limit: 5,
          // 固定取验证码的有效期, 不跟 guard 的 TTL (取整后会比验证码早到期)
          windowSeconds: 600
        }
      ])
    }
    // 换码、换邮箱都落在不同的键上
    expect(new Set(calls.map(([[dim]]) => dim.key)).size).toBe(3)
  })

  it('读到的码在预留之前被新发的码顶掉或过期: 已失效, 不比对', async () => {
    reserveAttemptMock.mockResolvedValueOnce({
      allowed: false,
      reason: 'guard-mismatch'
    })
    const replaced = await guess(CODE)
    reserveAttemptMock.mockResolvedValueOnce({
      allowed: false,
      reason: 'guard-missing'
    })
    const expired = await guess(CODE)

    expect(replaced).toEqual(GONE)
    expect(expired).toEqual(GONE)
    expect(settleSuccessMock).not.toHaveBeenCalled()
  })

  it('计不了数就不放行: 猜对也回「暂不可用」', async () => {
    const error = new Error('redis unavailable')
    reserveAttemptMock.mockRejectedValueOnce(error)

    expect(await guess(CODE)).toEqual(UNAVAILABLE)
    expect(kunLogMock).toHaveBeenCalledWith(
      'auth.dependency_failed',
      { stage: 'email_code_reserve' },
      error
    )
    expect(settleSuccessMock).not.toHaveBeenCalled()
  })

  it('清不掉计数不算失败', async () => {
    const error = new Error('redis unavailable')
    settleSuccessMock.mockRejectedValueOnce(error)

    expect(await guess(CODE)).toEqual({ ok: true })
    expect(kunLogMock).toHaveBeenCalledWith(
      'auth.dependency_failed',
      { stage: 'email_code_settle' },
      error
    )
  })
})
