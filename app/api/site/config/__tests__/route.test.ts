import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  getKvMock,
  setKvMock,
  findSettingMock,
  kunLogMock,
  verifyHeaderCookieMock,
  cookiesMock
} = vi.hoisted(() => ({
  getKvMock: vi.fn(),
  setKvMock: vi.fn(),
  findSettingMock: vi.fn(),
  kunLogMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  cookiesMock: vi.fn()
}))

vi.mock('~/lib/redis', () => ({ getKv: getKvMock, setKv: setKvMock }))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    admin_setting: { first: findSettingMock }
  })
)

vi.mock('~/lib/log.server', () => ({ kunLog: kunLogMock }))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('next/headers', () => ({ cookies: cookiesMock }))

import { GET, dynamic } from '~/app/api/site/config/route'
import { kunFactoryRedirectConfig } from '~/config/redirect'

const savedConfig = {
  enableRedirect: false,
  excludedDomains: ['example.com'],
  delaySeconds: 12
}

// 带着登录 cookie 来的请求与游客的请求应答相同: 这个入口不读它
const request = new Request('http://localhost/api/site/config', {
  headers: { cookie: 'kun-touchgal-token=whatever' }
}) as unknown as Parameters<typeof GET>[0]

beforeEach(() => {
  vi.resetAllMocks()
  getKvMock.mockResolvedValue(JSON.stringify(savedConfig))
  findSettingMock.mockResolvedValue(null)
})

describe('GET /api/site/config', () => {
  it('只回外链策略的两项, 不带跳转延时', async () => {
    const response = await GET(request)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      externalLink: { enableRedirect: false, excludedDomains: ['example.com'] }
    })
  })

  // Redis 没有、库里有: 回的仍只是那两项, 不是库里的整行
  it('库里读到的设置同样只回两项', async () => {
    getKvMock.mockResolvedValue(null)
    findSettingMock.mockResolvedValue({ key: 'redirect', value: savedConfig })

    const response = await GET(request)

    await expect(response.json()).resolves.toEqual({
      externalLink: { enableRedirect: false, excludedDomains: ['example.com'] }
    })
  })

  it('不读会话', async () => {
    await GET(request)

    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(cookiesMock).not.toHaveBeenCalled()
  })

  // 游客页面里的 JS 收到过 no-store 的应答, 整页就进不了 bfcache; 加了 stale-while-revalidate,
  // 后台改设置之后过期的旧值还会再回一次
  it('让浏览器缓存一分钟: public, 不带 no-store 与 stale-while-revalidate', async () => {
    const cacheControl = (await GET(request)).headers.get('Cache-Control')

    expect(cacheControl).toBe('public, max-age=60')
    expect(cacheControl).not.toContain('no-store')
    expect(cacheControl).not.toContain('stale-while-revalidate')
  })

  it.each([
    ['Redis', () => getKvMock.mockRejectedValue(new Error('redis down'))],
    [
      '库',
      () => {
        getKvMock.mockResolvedValue(null)
        findSettingMock.mockRejectedValue(new Error('db down'))
      }
    ]
  ])('%s 读不到设置时仍是 200, 回出厂默认', async (_name, arrange) => {
    arrange()

    const response = await GET(request)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      externalLink: {
        enableRedirect: kunFactoryRedirectConfig.enableRedirect,
        excludedDomains: kunFactoryRedirectConfig.excludedDomains
      }
    })
    expect(kunLogMock).toHaveBeenCalledWith(
      'site.redirect_config_fallback',
      {},
      expect.any(Error)
    )
  })

  it('每次请求现算, 不在构建时冻结', () => {
    expect(dynamic).toBe('force-dynamic')
  })
})
