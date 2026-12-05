import { createHash, randomUUID } from 'crypto'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import {
  openRedisContract,
  redisContractUrl
} from '~/lib/__tests__/redisContract'
import { getKunSiteDayKey } from '~/utils/time'
import type { RedisContract } from '~/lib/__tests__/redisContract'

// 发码的冷却在真 Redis 上的语义 (运行方式见 lib/__tests__/redisContract.ts): 两条冷却各是一次
// SET NX, 同时到达的请求只有一个发得出去。mock 掉 ~/lib/redis 的用例证明不了原子性 ——
// 原来「先 GET 后 SET」的写法在这里是 30 个并发全部发出。
// 每个信箱每个站点日的发码上限也在这里: 计数、键的口径与过期只有真实例上看得到

const COOLDOWN = '您发送邮件的频率太快了, 请 60 秒后重试'
const DAILY = '该邮箱今天请求验证码的次数已达上限, 请明天再试'

// 键里是小写邮箱的摘要, 不是邮箱本身
const sendsKey = (email: string, day = getKunSiteDayKey()) =>
  `auth:email-code:sends:${day}:${createHash('sha256').update(email.toLowerCase()).digest('hex')}`

const sent = vi.hoisted(() => ({ subjects: [] as string[] }))
const browser = vi.hoisted(() => ({ jar: new Map<string, string>() }))

vi.mock('~/app/api/utils/sendKunEmail', () => ({
  sendKunEmail: async (payload: { subject: string }) => {
    sent.subjects.push(payload.subject)
  }
}))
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

describe.skipIf(!redisContractUrl)(
  'email code send cooldown on real Redis',
  () => {
    let kv: RedisContract
    let send: (typeof import('~/app/api/utils/sendVerificationCodeEmail'))['sendVerificationCodeEmail']
    let verify: (typeof import('~/app/api/utils/verifyVerificationCode'))['verifyVerificationCode']
    let createdKeys: string[] = []

    beforeAll(async () => {
      kv = await openRedisContract()
      ;({ sendVerificationCodeEmail: send } =
        await import('~/app/api/utils/sendVerificationCodeEmail'))
      ;({ verifyVerificationCode: verify } =
        await import('~/app/api/utils/verifyVerificationCode'))
    })

    afterEach(async () => {
      if (createdKeys.length) {
        await kv.del(...createdKeys)
      }
      createdKeys = []
      sent.subjects = []
      browser.jar = new Map()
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

    const newEmail = () => {
      const email = `Contract-${randomUUID()}@Example.invalid`
      createdKeys.push(
        email,
        `limit:email:${email.toLowerCase()}`,
        sendsKey(email)
      )
      return email
    }

    const sendFrom = (
      ip: string,
      email: string,
      type: 'register' | 'reset' = 'register'
    ) => send(new Headers({ 'x-real-ip': ip }), email, type)

    it('sends once when many requests for one address arrive together from one IP', async () => {
      const ip = newIp()
      const email = newEmail()

      const results = await Promise.all(
        Array.from({ length: 30 }, () => sendFrom(ip, email))
      )

      expect(results.filter((result) => result === COOLDOWN)).toHaveLength(29)
      expect(sent.subjects).toHaveLength(1)
    })

    it('sends once when one IP asks for many different addresses together', async () => {
      const ip = newIp()
      const emails = Array.from({ length: 20 }, newEmail)

      const results = await Promise.all(
        emails.map((email) => sendFrom(ip, email))
      )

      expect(results.filter((result) => result === COOLDOWN)).toHaveLength(19)
      expect(sent.subjects).toHaveLength(1)
    })

    it('treats case variants of one address as the same mailbox, across IPs', async () => {
      const email = newEmail()
      const variants = [email, email.toLowerCase(), email.toUpperCase()]
      createdKeys.push(...variants)

      const results = await Promise.all(
        variants.map((variant) => sendFrom(newIp(), variant))
      )

      expect(results.filter((result) => result === COOLDOWN)).toHaveLength(2)
      expect(sent.subjects).toHaveLength(1)
    })

    it('keeps both cooldowns for sixty seconds and stores no code in them', async () => {
      const ip = newIp()
      const email = newEmail()

      await sendFrom(ip, email)

      for (const key of [
        `limit:ip:${ip}`,
        `limit:email:${email.toLowerCase()}`
      ]) {
        expect(await kv.get(key)).toBe('1')
        const ttl = await kv.ttl(key)
        expect(ttl).toBeLessThanOrEqual(60)
        expect(ttl).toBeGreaterThan(55)
      }
    })

    it('leaves the address alone when the IP is still cooling down', async () => {
      const ip = newIp()
      await sendFrom(ip, newEmail())
      const email = newEmail()

      expect(await sendFrom(ip, email)).toBe(COOLDOWN)
      expect(await kv.get(`limit:email:${email.toLowerCase()}`)).toBeNull()
      expect(await kv.get(email)).toBeNull()
    })

    // 发码 → 校验的整条链路: 码只有发起它的浏览器用得了
    it('issues a code that only the requesting browser can redeem', async () => {
      const email = newEmail()
      await sendFrom(newIp(), email)
      const code = sent.subjects[0].slice(0, 6)
      expect(await kv.get(email)).toBe(code)
      const requester = browser.jar

      browser.jar = new Map()
      expect(await verify(email, code)).toEqual({
        ok: false,
        message: '验证码已失效, 请在当前浏览器重新发送验证码'
      })

      browser.jar = requester
      expect(await verify(email, code)).toEqual({ ok: true })
    })

    describe('daily cap per mailbox', () => {
      // 钉住日期 (只换 Date, 不动定时器): 站点日 2031-03-04 的正午, 用例不会跨着 0 点跑
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(new Date('2031-03-04T04:00:00.000Z'))
      })

      afterEach(() => {
        vi.useRealTimers()
      })

      // 冷却过去之后的下一次: 换一个 IP, 把这个信箱的冷却拿掉
      const sendAfterCooldown = async (
        email: string,
        type?: 'register' | 'reset'
      ) => {
        await kv.del(`limit:email:${email.toLowerCase()}`)
        return sendFrom(newIp(), email, type)
      }

      const sendTimes = async (
        email: string,
        times: number,
        type?: 'register' | 'reset'
      ) => {
        const results = []
        for (let i = 0; i < times; i++) {
          results.push(await sendAfterCooldown(email, type))
        }
        return results
      }

      it('issues ten codes for one mailbox in a site day and refuses the eleventh', async () => {
        const email = newEmail()

        // 名额是两个入口共用的一份: 改邮箱的入口发满十个, 两个入口就都发不出第十一个
        expect(await sendTimes(email, 10, 'reset')).toEqual(
          Array.from({ length: 10 }, () => undefined)
        )
        const tenthCode = await kv.get(email)

        expect(await sendAfterCooldown(email, 'reset')).toBe(DAILY)
        expect(await sendAfterCooldown(email, 'register')).toBe(DAILY)
        // 被拒的这一次没有换掉验证码, 也没有发信
        expect(await kv.get(email)).toBe(tenthCode)
        expect(sent.subjects).toHaveLength(10)
        expect(sent.subjects[9].slice(0, 6)).toBe(tenthCode)
        expect(await kv.get(sendsKey(email))).toBe('10')

        // 别的信箱不受影响
        expect(await sendFrom(newIp(), newEmail())).toBeUndefined()
      })

      it('keeps the count until the site day is over', async () => {
        const email = newEmail()
        await sendFrom(newIp(), email)
        // 之后的发码不续期: 窗口从当天第一次起算
        await sendAfterCooldown(email)

        expect(await kv.get(sendsKey(email))).toBe('2')
        const ttl = await kv.ttl(sendsKey(email))
        expect(ttl).toBeLessThanOrEqual(24 * 60 * 60)
        expect(ttl).toBeGreaterThan(24 * 60 * 60 - 60)
      })

      it('counts case variants of one address as the same mailbox', async () => {
        const email = newEmail()
        const variants = [email, email.toLowerCase(), email.toUpperCase()]
        createdKeys.push(...variants)

        for (let i = 0; i < 10; i++) {
          expect(await sendAfterCooldown(variants[i % 3])).toBeUndefined()
        }

        for (const variant of variants) {
          expect(await sendAfterCooldown(variant)).toBe(DAILY)
        }
        expect(sent.subjects).toHaveLength(10)
      })

      it('does not count a request that is turned away by a cooldown', async () => {
        const ip = newIp()
        const email = newEmail()
        await sendFrom(ip, email)

        // 这个 IP 还在冷却; 换一个 IP 则是这个信箱还在冷却
        expect(await sendFrom(ip, email)).toBe(COOLDOWN)
        expect(await sendFrom(newIp(), email)).toBe(COOLDOWN)

        expect(await kv.get(sendsKey(email))).toBe('1')
      })

      it('starts a fresh count when the site day turns over', async () => {
        const email = newEmail()
        createdKeys.push(sendsKey(email, 20310305))
        await sendTimes(email, 10)

        // 站点日按 UTC+8 算: 0 点之前的最后一毫秒仍是当天
        vi.setSystemTime(new Date('2031-03-04T15:59:59.999Z'))
        expect(await sendAfterCooldown(email)).toBe(DAILY)

        vi.setSystemTime(new Date('2031-03-04T16:00:00.000Z'))
        expect(await sendAfterCooldown(email)).toBeUndefined()
        expect(await kv.get(sendsKey(email, 20310305))).toBe('1')
        expect(sent.subjects).toHaveLength(11)
      })
    })
  }
)
