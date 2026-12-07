import { createHash, randomUUID } from 'crypto'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import {
  openRedisContract,
  redisContractUrl
} from '~/lib/__tests__/redisContract'
import type { RedisContract } from '~/lib/__tests__/redisContract'

// 邮箱验证码的错误次数上限与浏览器归属在真 Redis 上的语义 (运行方式见
// lib/__tests__/redisContract.ts)。内存替身不模拟 guard 与 TTL: 「计数不比验证码先过期」
// 「并发也只有五次」「猜对不消费验证码」只有这里测得出来。期望值全部是字面量

// 这个浏览器带着的 cookie: 换一个罐子就是换一个浏览器
const browser = vi.hoisted(() => ({ jar: new Map<string, string>() }))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = browser.jar.get(name)
      return value === undefined ? undefined : { name, value }
    },
    set: (name: string, value: string) => {
      browser.jar.set(name, value)
    }
  })
}))

const INVALID = { ok: false, message: '您的验证码无效, 请重新输入' }
const GONE = {
  ok: false,
  message: '验证码已失效, 请在当前浏览器重新发送验证码'
}
const EXHAUSTED = {
  ok: false,
  message: '验证码错误次数过多, 请重新发送验证码'
}
const CODE = '012345'
const WRONG = '999999'

const digestOf = (email: string, code: string) =>
  createHash('sha256').update(`${email}\n${code}`).digest('hex')
const attemptsKey = (email: string, code: string) =>
  `auth:email-code:attempts:${digestOf(email, code)}`
const ownerKey = (email: string, code: string) =>
  `auth:email-code:owner:${digestOf(email, code)}`

describe.skipIf(!redisContractUrl)('email code attempts on real Redis', () => {
  let kv: RedisContract
  let verify: (typeof import('~/app/api/utils/verifyVerificationCode'))['verifyVerificationCode']
  let setKv: (typeof import('~/lib/redis'))['setKv']
  let bind: (typeof import('~/app/api/utils/emailCodeBrowser'))['bindEmailCodeToBrowser']
  let createdKeys: string[] = []

  beforeAll(async () => {
    kv = await openRedisContract()
    ;({ setKv } = await import('~/lib/redis'))
    ;({ bindEmailCodeToBrowser: bind } =
      await import('~/app/api/utils/emailCodeBrowser'))
    ;({ verifyVerificationCode: verify } =
      await import('~/app/api/utils/verifyVerificationCode'))
  })

  afterEach(async () => {
    if (createdKeys.length) {
      await kv.del(...createdKeys)
    }
    createdKeys = []
    browser.jar = new Map()
  })

  afterAll(() => {
    kv?.close()
  })

  // 与 sendVerificationCodeEmail 同一个写法: 先把码绑到当前的浏览器, 再写验证码 (键是裸邮箱)
  const issue = async (email: string, code: string) => {
    createdKeys.push(email, attemptsKey(email, code), ownerKey(email, code))
    await bind(email, code, 600)
    await setKv(email, code, 600)
  }

  const newEmail = () => `contract-${randomUUID()}@example.invalid`

  const guessTimes = async (times: number, email: string, code: string) => {
    const results = []
    for (let index = 0; index < times; index++) {
      results.push(await verify(email, code))
    }
    return results
  }

  it('gives an issued code five guesses, then refuses even the right one', async () => {
    const email = newEmail()
    await issue(email, CODE)

    expect(await guessTimes(6, email, WRONG)).toEqual([
      INVALID,
      INVALID,
      INVALID,
      INVALID,
      EXHAUSTED,
      EXHAUSTED
    ])
    expect(await verify(email, CODE)).toEqual(EXHAUSTED)
    // 被拒的那几次不再加
    expect(await kv.get(attemptsKey(email, CODE))).toBe('5')
    expect(await kv.get(email)).toBe(CODE)
  })

  it('clears the count on a right guess and leaves the code in place', async () => {
    const email = newEmail()
    await issue(email, CODE)
    await guessTimes(4, email, WRONG)

    expect(await verify(email, CODE)).toEqual({ ok: true })
    expect(await kv.get(attemptsKey(email, CODE))).toBeNull()
    expect(await kv.get(email)).toBe(CODE)
    // 同一个码还能再交, 并且又有完整的五次
    expect(await guessTimes(4, email, WRONG)).toEqual([
      INVALID,
      INVALID,
      INVALID,
      INVALID
    ])
    expect(await verify(email, CODE)).toEqual({ ok: true })
  })

  it('starts a fresh count when a new code is issued', async () => {
    const email = newEmail()
    await issue(email, CODE)
    await guessTimes(5, email, WRONG)

    await issue(email, '543210')

    expect(await verify(email, WRONG)).toEqual(INVALID)
    expect(await kv.get(attemptsKey(email, '543210'))).toBe('1')
    expect(await verify(email, '543210')).toEqual({ ok: true })
    // 旧码已经不在了: 拿它来猜算在新码头上
    expect(await verify(email, CODE)).toEqual(INVALID)
    expect(await kv.get(attemptsKey(email, '543210'))).toBe('1')
  })

  // 计数先过期的话, 用完次数的码在自己过期之前又有五次。发码之后过了 0.7 秒才来猜:
  // 验证码剩下的寿命不是整秒, 按 Redis TTL 取整 (四舍五入) 来定计数的寿命就会早 0.3 秒
  it('never lets the count expire before the code', async () => {
    const email = newEmail()
    await issue(email, CODE)
    await kv.pexpire(email, 599_300)

    await verify(email, WRONG)

    const codeTtl = await kv.pttl(email)
    const countTtl = await kv.pttl(attemptsKey(email, CODE))
    expect(countTtl).toBeGreaterThanOrEqual(codeTtl)
    expect(countTtl).toBeLessThanOrEqual(600_000)
  })

  it('lets only five of many concurrent wrong guesses through', async () => {
    const email = newEmail()
    await issue(email, CODE)

    const results = await Promise.all(
      Array.from({ length: 30 }, () => verify(email, WRONG))
    )

    expect(results.filter((result) => !result.ok)).toHaveLength(30)
    expect(
      results.filter(
        (result) => !result.ok && result.message === INVALID.message
      )
    ).toHaveLength(4)
    expect(await kv.get(attemptsKey(email, CODE))).toBe('5')
    expect(await verify(email, CODE)).toEqual(EXHAUSTED)
  })

  it('counts nothing when no code is pending for the address', async () => {
    const email = newEmail()
    createdKeys.push(attemptsKey(email, CODE))

    expect(await verify(email, CODE)).toEqual(GONE)
    expect(await kv.get(attemptsKey(email, CODE))).toBeNull()
  })

  // 计数是所有来猜的人共用的: 别的浏览器碰不到它, 才没法替人把码猜废
  it('lets only the browser that requested the code guess: others are neither compared nor counted', async () => {
    const email = newEmail()
    await issue(email, CODE)
    const requester = browser.jar

    browser.jar = new Map()
    const noCookie = await guessTimes(6, email, WRONG)
    const noCookieRightCode = await verify(email, CODE)
    // 另一个浏览器给别的地址发过码, 带着它自己的 cookie
    await issue(newEmail(), CODE)
    const otherBrowser = await guessTimes(6, email, WRONG)
    const otherBrowserRightCode = await verify(email, CODE)

    expect(noCookie).toEqual(Array(6).fill(GONE))
    expect(noCookieRightCode).toEqual(GONE)
    expect(otherBrowser).toEqual(Array(6).fill(GONE))
    expect(otherBrowserRightCode).toEqual(GONE)
    expect(await kv.get(attemptsKey(email, CODE))).toBeNull()

    // 发起它的浏览器: 五次都还在
    browser.jar = requester
    expect(await guessTimes(4, email, WRONG)).toEqual(Array(4).fill(INVALID))
    expect(await verify(email, CODE)).toEqual({ ok: true })
  })

  // 沿用的话, 能往别人浏览器里塞 cookie 的人可以让别人的码绑到他知道的值上
  it('gives the browser a fresh token on every send instead of reusing the one it holds', async () => {
    const email = newEmail()
    await issue(email, CODE)
    const [[, firstToken]] = [...browser.jar]

    await issue(email, '543210')
    const [[, secondToken]] = [...browser.jar]

    expect(secondToken).not.toBe(firstToken)
    expect(await verify(email, '543210')).toEqual({ ok: true })
  })

  it('hands the address over when another browser requests a new code', async () => {
    const email = newEmail()
    await issue(email, CODE)
    const first = browser.jar

    browser.jar = new Map()
    await issue(email, '543210')

    expect(await verify(email, '543210')).toEqual({ ok: true })
    browser.jar = first
    expect(await verify(email, '543210')).toEqual(GONE)
    expect(await verify(email, CODE)).toEqual(GONE)
  })

  it('stores only a digest of the browser token, for as long as the code lives', async () => {
    const email = newEmail()
    await issue(email, CODE)

    const [[, token]] = [...browser.jar]
    expect(await kv.get(ownerKey(email, CODE))).toBe(
      createHash('sha256').update(token).digest('hex')
    )
    const ttl = await kv.ttl(ownerKey(email, CODE))
    expect(ttl).toBeLessThanOrEqual(600)
    expect(ttl).toBeGreaterThan(595)
  })
})
