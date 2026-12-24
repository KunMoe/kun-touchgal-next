import { beforeEach, describe, expect, it, vi } from 'vitest'
import { adminUpdateDlsiteSchema } from '~/validations/admin'

const {
  kunParsePutBodyMock,
  verifyHeaderCookieMock,
  getKvMock,
  setKvMock,
  findSettingMock,
  upsertSettingMock,
  createLogMock,
  kunLogMock
} = vi.hoisted(() => ({
  kunParsePutBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  getKvMock: vi.fn(),
  setKvMock: vi.fn(),
  findSettingMock: vi.fn(),
  upsertSettingMock: vi.fn(),
  createLogMock: vi.fn(),
  kunLogMock: vi.fn()
}))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParsePutBody: kunParsePutBodyMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/lib/redis', () => ({
  getKv: getKvMock,
  setKv: setKvMock
}))

vi.mock('~/lib/log.server', () => ({ kunLog: kunLogMock }))

// 读走顶层客户端; 写 (upsert 与审计) 在同一个事务里, 事务客户端与顶层客户端分开摆,
// 写落在顶层客户端上 (事务之外) 会因为没有这个方法而失败
const transactionClient = {
  admin_setting: { upsert: upsertSettingMock },
  admin_log: { create: createLogMock }
}

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    admin_setting: { first: findSettingMock },
    transaction: async (
      run: (tx: typeof transactionClient) => Promise<unknown>
    ) => {
      events.push('transaction-start')
      const result = await run(transactionClient)
      events.push('transaction-commit')
      return result
    }
  })
)

import { GET, PUT } from '~/app/api/admin/setting/dlsite/route'
import {
  getDlsiteConfigOrFactory,
  kunFactoryDlsiteConfig
} from '~/app/api/admin/setting/dlsite/getDlsiteConfig'

const REDIS_KEY = 'admin:config:dlsite'

const events: string[] = []

const savedConfig = {
  couponLink: 'https://www.dlsite.com/home/campaign/coupon',
  affiliateId: 'touchgal'
}

const getRequest = new Request(
  'http://localhost/api/admin/setting/dlsite'
) as unknown as Parameters<typeof GET>[0]

const putRequest = new Request('http://localhost/api/admin/setting/dlsite', {
  method: 'PUT'
}) as unknown as Parameters<typeof PUT>[0]

beforeEach(() => {
  vi.resetAllMocks()
  events.length = 0
  verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 4, name: 'root' })
  kunParsePutBodyMock.mockResolvedValue(savedConfig)
  getKvMock.mockResolvedValue(null)
  findSettingMock.mockResolvedValue(null)
  upsertSettingMock.mockResolvedValue({})
  setKvMock.mockImplementation(async () => {
    events.push('redis')
  })
  createLogMock.mockResolvedValue({})
})

describe('GET /api/admin/setting/dlsite', () => {
  it('returns the cached config on a redis hit without touching the db', async () => {
    getKvMock.mockResolvedValue(JSON.stringify(savedConfig))

    const response = await GET(getRequest)

    await expect(response.json()).resolves.toEqual(savedConfig)
    expect(getKvMock).toHaveBeenCalledWith(REDIS_KEY)
    expect(findSettingMock).not.toHaveBeenCalled()
  })

  it('falls back to admin_setting on a redis miss and backfills the cache', async () => {
    findSettingMock.mockResolvedValue({ key: 'dlsite', value: savedConfig })

    const response = await GET(getRequest)

    await expect(response.json()).resolves.toEqual(savedConfig)
    expect(findSettingMock).toHaveBeenCalledWith({ where: { key: 'dlsite' } })
    expect(setKvMock).toHaveBeenCalledWith(
      REDIS_KEY,
      JSON.stringify(savedConfig),
      86400
    )
  })

  // 从未保存过: 两项都是空串 (没配置), 不是 null 或缺键
  it('falls back to the factory default only when both redis and db are empty', async () => {
    const response = await GET(getRequest)

    await expect(response.json()).resolves.toEqual({
      couponLink: '',
      affiliateId: ''
    })
    expect(setKvMock).toHaveBeenCalledWith(
      REDIS_KEY,
      JSON.stringify(kunFactoryDlsiteConfig),
      86400
    )
  })

  it('rejects unauthenticated and low-role users', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    await expect((await GET(getRequest)).json()).resolves.toBe('用户未登录')

    verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 3 })
    await expect((await GET(getRequest)).json()).resolves.toBe(
      '本页面仅超级管理员可访问'
    )
    expect(getKvMock).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/setting/dlsite', () => {
  it('writes through to admin_setting and refreshes the cache', async () => {
    const response = await PUT(putRequest)

    await expect(response.json()).resolves.toEqual({})
    expect(upsertSettingMock).toHaveBeenCalledWith({
      create: { key: 'dlsite', value: savedConfig },
      update: { value: savedConfig },
      conflictOn: ['key']
    })
    expect(setKvMock).toHaveBeenCalledWith(
      REDIS_KEY,
      JSON.stringify(savedConfig),
      86400
    )
  })

  // 这两项决定全站购买菜单的去向与推广归属: 改动与审计同一个事务, 提交之后才刷缓存
  it('records the change in the same transaction, before touching redis', async () => {
    await PUT(putRequest)

    expect(createLogMock.mock.calls).toEqual([
      [
        {
          data: {
            type: 'update',
            user_id: 1,
            actor_name: 'root',
            content: `管理员 root 更新了 DLsite 推广设置\n\n${JSON.stringify(savedConfig)}`
          }
        }
      ]
    ])
    expect(events).toEqual(['transaction-start', 'transaction-commit', 'redis'])
  })

  it('leaves redis alone when the audit row cannot be written', async () => {
    createLogMock.mockRejectedValue(new Error('insert failed'))

    await expect(PUT(putRequest)).rejects.toThrow('insert failed')
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('returns the validation error message without persisting anything', async () => {
    kunParsePutBodyMock.mockResolvedValue(
      'DLsite 优惠券链接须为 http(s) 开头的完整网址'
    )

    const response = await PUT(putRequest)

    await expect(response.json()).resolves.toBe(
      'DLsite 优惠券链接须为 http(s) 开头的完整网址'
    )
    expect(upsertSettingMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })

  // value 是 jsonb: 孤立代理会让 PG 拒收整条写入; JSON 请求体的 \u 转义能带进来,
  // 而 URL 校验放它过 (WHATWG 解析前先把孤立代理换成 U+FFFD, 校验看不见它)
  it('writes lone surrogates as U+FFFD to the jsonb column and the cache', async () => {
    const couponLink = 'https://example.com/coupon/\udc00'
    expect(
      adminUpdateDlsiteSchema.safeParse({ couponLink, affiliateId: '' }).success
    ).toBe(true)
    kunParsePutBodyMock.mockResolvedValue({ ...savedConfig, couponLink })

    await PUT(putRequest)

    const written = {
      ...savedConfig,
      couponLink: 'https://example.com/coupon/\ufffd'
    }
    expect(upsertSettingMock).toHaveBeenCalledWith({
      create: { key: 'dlsite', value: written },
      update: { value: written },
      conflictOn: ['key']
    })
    expect(setKvMock).toHaveBeenCalledWith(
      REDIS_KEY,
      JSON.stringify(written),
      86400
    )
  })

  it('rejects low-role users before persisting', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 3 })

    const response = await PUT(putRequest)

    await expect(response.json()).resolves.toBe('本页面仅超级管理员可访问')
    expect(upsertSettingMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })
})

// 游戏页的购买菜单用这个读取: 设置读不到时页面照常渲染, 只是这一次没有推广 ID 与优惠券项
describe('getDlsiteConfigOrFactory', () => {
  it('returns the saved config when it can be read', async () => {
    getKvMock.mockResolvedValue(JSON.stringify(savedConfig))

    await expect(getDlsiteConfigOrFactory()).resolves.toEqual(savedConfig)
    expect(kunLogMock).not.toHaveBeenCalled()
  })

  it.each([
    ['redis', () => getKvMock.mockRejectedValue(new Error('redis down'))],
    ['the db', () => findSettingMock.mockRejectedValue(new Error('db down'))]
  ])(
    'falls back to the factory default and logs when %s is down',
    async (_name, arrange) => {
      arrange()

      await expect(getDlsiteConfigOrFactory()).resolves.toEqual({
        couponLink: '',
        affiliateId: ''
      })
      expect(kunLogMock).toHaveBeenCalledWith(
        'site.dlsite_config_fallback',
        {},
        expect.any(Error)
      )
    }
  )
})

const parseDlsite = (input: unknown) => {
  const result = adminUpdateDlsiteSchema.safeParse(input)
  return result.success ? result.data : result.error.issues[0].message
}

describe('adminUpdateDlsiteSchema couponLink', () => {
  const base = { affiliateId: '' }

  it('accepts an empty string as "not configured"', () => {
    expect(parseDlsite({ ...base, couponLink: '' })).toEqual({
      couponLink: '',
      affiliateId: ''
    })
    expect(parseDlsite({ ...base, couponLink: '   ' })).toEqual({
      couponLink: '',
      affiliateId: ''
    })
  })

  it('accepts http(s) urls and trims surrounding whitespace', () => {
    expect(
      parseDlsite({
        ...base,
        couponLink: '  https://www.dlsite.com/home/campaign/coupon?x=1  '
      })
    ).toEqual({
      couponLink: 'https://www.dlsite.com/home/campaign/coupon?x=1',
      affiliateId: ''
    })
    expect(parseDlsite({ ...base, couponLink: 'http://example.com' })).toEqual({
      couponLink: 'http://example.com',
      affiliateId: ''
    })
  })

  // 这个值原样成为访客页面上的链接地址: javascript: 之类的协议与缺协议的写法都不收
  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://example.com/coupon',
    'www.dlsite.com/home/campaign/coupon',
    '//www.dlsite.com/coupon',
    '/coupon',
    'not a url'
  ])('rejects %s', (couponLink) => {
    expect(parseDlsite({ ...base, couponLink })).toBe(
      'DLsite 优惠券链接须为 http(s) 开头的完整网址'
    )
  })

  it('caps the length at 1000 characters', () => {
    const prefix = 'https://example.com/'
    const atLimit = prefix + 'a'.repeat(1000 - prefix.length)

    expect(parseDlsite({ ...base, couponLink: atLimit })).toEqual({
      couponLink: atLimit,
      affiliateId: ''
    })
    expect(parseDlsite({ ...base, couponLink: `${atLimit}a` })).toBe(
      'DLsite 优惠券链接最多 1000 个字符'
    )
  })

  it('requires the key and a string value', () => {
    expect(adminUpdateDlsiteSchema.safeParse(base).success).toBe(false)
    expect(
      adminUpdateDlsiteSchema.safeParse({ ...base, couponLink: null }).success
    ).toBe(false)
  })
})

describe('adminUpdateDlsiteSchema affiliateId', () => {
  const base = { couponLink: '' }

  it('accepts an empty string as "not configured"', () => {
    expect(parseDlsite({ ...base, affiliateId: '' })).toEqual({
      couponLink: '',
      affiliateId: ''
    })
  })

  it('accepts letters, digits, underscores and hyphens, trimmed', () => {
    expect(parseDlsite({ ...base, affiliateId: '  Touch_gal-01  ' })).toEqual({
      couponLink: '',
      affiliateId: 'Touch_gal-01'
    })
  })

  // 推广 ID 拼进购买链接的路径 (…/aid/<推广 ID>/id/<编号>.html): 能改写路径的字符一律不收
  it.each([
    'a/b',
    '../x',
    'a.b',
    'a b',
    'a?b=1',
    'a#b',
    'a%2Fb',
    'a\\b',
    'a\nb',
    '推广'
  ])('rejects %j', (affiliateId) => {
    expect(parseDlsite({ ...base, affiliateId })).toBe(
      'DLsite 推广 ID 只能包含字母、数字、下划线与连字符'
    )
  })

  it('caps the length at 64 characters', () => {
    expect(parseDlsite({ ...base, affiliateId: 'a'.repeat(64) })).toEqual({
      couponLink: '',
      affiliateId: 'a'.repeat(64)
    })
    expect(parseDlsite({ ...base, affiliateId: 'a'.repeat(65) })).toBe(
      'DLsite 推广 ID 最多 64 个字符'
    )
  })

  it('requires the key and a string value', () => {
    expect(adminUpdateDlsiteSchema.safeParse(base).success).toBe(false)
    expect(
      adminUpdateDlsiteSchema.safeParse({ ...base, affiliateId: 123 }).success
    ).toBe(false)
  })
})
