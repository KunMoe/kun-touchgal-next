import { randomUUID } from 'crypto'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import { NextRequest } from 'next/server'
import {
  openRedisContract,
  redisContractUrl
} from '~/lib/__tests__/redisContract'
import type { RedisContract } from '~/lib/__tests__/redisContract'

// 找回密码的发信冷却在真 Redis 上的语义 (运行方式见 lib/__tests__/redisContract.ts): 两条冷却
// 各是一次 SET NX, 同时到达的请求只有一个发得出去。邮箱的键与发验证码那边是同一个

const COOLDOWN = '您发送邮件的频率太快了, 请 60 秒后重试'

const sent = vi.hoisted(() => ({ bodies: [] as string[] }))

vi.mock('~/server/mail/sendKunEmail', () => ({
  sendKunEmail: async (payload: { plain_body: string }) => {
    sent.bodies.push(payload.plain_body)
  }
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => undefined })
}))
// 「库里存的邮箱」保留注册时的大小写; nobody 开头的没有账号
vi.mock('~/server/identity/lookup', () => ({
  findUserByEmailForReset: async (email: string) =>
    email.startsWith('nobody')
      ? null
      : { id: 7, email: email.replace(/^contract/i, 'Contract') }
}))

describe.skipIf(!redisContractUrl)(
  'forgot password cooldown on real Redis',
  () => {
    let kv: RedisContract
    let post: (typeof import('~/app/api/forgot/request/route'))['POST']
    let sendCode: (typeof import('~/app/api/utils/sendVerificationCodeEmail'))['sendVerificationCodeEmail']
    let createdKeys: string[] = []

    beforeAll(async () => {
      kv = await openRedisContract()
      ;({ POST: post } = await import('~/app/api/forgot/request/route'))
      ;({ sendVerificationCodeEmail: sendCode } =
        await import('~/app/api/utils/sendVerificationCodeEmail'))
    })

    afterEach(async () => {
      createdKeys.push(
        ...sent.bodies.flatMap((body) => {
          const token = body.match(/token=([\w-]+)/)?.[1]
          return token ? [`forgot:reset:${token}`] : []
        })
      )
      if (createdKeys.length) {
        await kv.del(...createdKeys)
      }
      createdKeys = []
      sent.bodies = []
    })

    afterAll(() => {
      kv?.close()
    })

    // 文档保留的地址段 (RFC 5737), 随机取, 不会与真实请求的键相撞
    const newIp = () => {
      const ip = `198.51.100.${Math.floor(Math.random() * 254) + 1}-${randomUUID()}`
      createdKeys.push(`limit:ip:${ip}`)
      return ip
    }

    const newEmail = (prefix = 'contract') => {
      const email = `${prefix}-${randomUUID()}@example.invalid`
      createdKeys.push(`limit:email:${email}`)
      return email
    }

    // 每个请求各带一枚有效的人机验证令牌: 挡住并发的只能是冷却
    const requestFrom = async (ip: string, email: string) => {
      const captcha = randomUUID().replaceAll('-', '')
      createdKeys.push(`captcha:verify:${captcha}`)
      await kv.set(`captcha:verify:${captcha}`, '1')
      const response = await post(
        new NextRequest('http://localhost/api/forgot/request', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-real-ip': ip },
          body: JSON.stringify({ email, captcha })
        })
      )
      return response.json()
    }

    it('sends once when many requests for one account arrive together from one IP', async () => {
      const ip = newIp()
      const email = newEmail()

      const results = await Promise.all(
        Array.from({ length: 30 }, () => requestFrom(ip, email))
      )

      expect(results.filter((result) => result === COOLDOWN)).toHaveLength(29)
      expect(sent.bodies).toHaveLength(1)
    })

    it('sends once when many IPs ask for one account together', async () => {
      const email = newEmail()

      const results = await Promise.all(
        Array.from({ length: 30 }, () => requestFrom(newIp(), email))
      )

      expect(results.filter((result) => result === COOLDOWN)).toHaveLength(29)
      expect(sent.bodies).toHaveLength(1)
    })

    it('lets one request through when one IP probes many unknown addresses together', async () => {
      const ip = newIp()

      const results = await Promise.all(
        Array.from({ length: 20 }, () => requestFrom(ip, newEmail('nobody')))
      )

      expect(results.filter((result) => result === COOLDOWN)).toHaveLength(19)
      expect(sent.bodies).toEqual([])
    })

    it('keeps both cooldowns for sixty seconds', async () => {
      const ip = newIp()
      const email = newEmail()

      expect(await requestFrom(ip, email)).toEqual({})

      for (const key of [`limit:ip:${ip}`, `limit:email:${email}`]) {
        expect(await kv.get(key)).toBe('1')
        const ttl = await kv.ttl(key)
        expect(ttl).toBeLessThanOrEqual(60)
        expect(ttl).toBeGreaterThan(55)
      }
    })

    // 库里存的邮箱带大写, 发验证码那边收到的是小写: 仍是同一个信箱
    it('shares the mailbox cooldown with the verification code mail', async () => {
      const email = newEmail()
      createdKeys.push(email)

      expect(await requestFrom(newIp(), email)).toEqual({})
      expect(
        await sendCode(new Headers({ 'x-real-ip': newIp() }), email, 'register')
      ).toBe(COOLDOWN)
      expect(sent.bodies).toHaveLength(1)
    })
  }
)
