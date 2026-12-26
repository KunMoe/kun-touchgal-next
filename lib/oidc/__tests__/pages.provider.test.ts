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
import type Provider from 'oidc-provider'
import type { Server } from 'node:http'

// 出错页、登出确认页与登出完成页在真实 oidc-provider 上的样子。点「退出」会不会连本站一起退出,
// 在 siteLogout.provider.test.ts (它提交的就是这张确认页上的表单)

const { resolveKunSiteSessionMock, hasPendingResourceMock } = vi.hoisted(
  () => ({
    resolveKunSiteSessionMock: vi.fn(),
    hasPendingResourceMock: vi.fn()
  })
)

vi.mock('~/server/auth/session', () => ({
  resolveKunSiteSession: resolveKunSiteSessionMock
}))

vi.mock('~/server/resource/pendingResourceCache', () => ({
  hasPendingResource: hasPendingResourceMock
}))

import { buildKunInteractionPolicy } from '~/lib/oidc/policy'
import {
  authorizeUrl,
  buildProvider,
  loginOnce,
  rpLogout,
  send,
  siteSessionResolver,
  startServer,
  submitLogoutPage,
  CLIENT_ID,
  type Browser
} from './_providerHarness'

// 后台填的名字 (CLIENT_NAME) 带着 HTML 的特殊字符, 页面上只能以转义后的样子出现
const SAFE_CLIENT_NAME = '论坛 &lt;b&gt;&amp;&quot;'

const readPage = async (res: Response) => {
  expect(res.headers.get('content-type')).toContain('text/html')
  const html = await res.text()
  expect(html).toContain('<html lang="zh-Hans">')
  expect(html).toContain('<a href="/">返回 TouchGal 首页</a>')
  // 不向第三方取资源 (上游的默认页从 fonts.googleapis.com 取字体)
  expect(html).not.toMatch(/@import|url\(|(?:src|href)="(?!\/[^/]|\/")/)
  expect(html).not.toContain('<b>')
  return {
    html,
    heading: /<h1>(.*?)<\/h1>/.exec(html)?.[1]
  }
}

describe('provider 自己输出的页面', () => {
  let provider: Provider
  let server: Server
  let base: string
  const browser = (): Browser => ({ base, jar: new Map() })

  beforeAll(async () => {
    provider = buildProvider(buildKunInteractionPolicy(), new Set(['7']))
    ;({ server, base } = await startServer(provider))
  })

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve))
  })

  beforeEach(() => {
    resolveKunSiteSessionMock.mockImplementation(
      siteSessionResolver(new Set([7]))
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('回调地址不匹配: 400 的中文出错页, 只写错误码, 不写协议说明', async () => {
    const res = await send(
      browser(),
      `/auth?client_id=${CLIENT_ID}&response_type=code&scope=openid` +
        `&redirect_uri=${encodeURIComponent('https://evil.example/cb')}`,
      undefined
    )

    expect(res.status).toBe(400)
    const { html, heading } = await readPage(res)
    expect(heading).toBe('请求没有完成')
    expect(html).toContain('<code>invalid_redirect_uri</code>')
    expect(html).not.toContain('registered redirect_uris')
    expect(html).not.toContain('evil.example')
  })

  it('服务端出错: 500 的出错页提示稍后重试, 不带内部报错', async () => {
    vi.spyOn(provider.Client, 'find').mockRejectedValue(
      new Error('connect ECONNREFUSED 10.0.0.5:5432')
    )

    const res = await send(browser(), authorizeUrl(), undefined)

    expect(res.status).toBe(500)
    const { html } = await readPage(res)
    expect(html).toContain('服务暂时出错')
    expect(html).toContain('<code>server_error</code>')
    expect(html).not.toContain('ECONNREFUSED')
  })

  it('登出确认失败 (没有对应的登出请求) 也是这张出错页', async () => {
    const res = await send(browser(), '/session/end/confirm', undefined, {
      method: 'POST',
      body: 'xsrf=wrong&logout=yes'
    })

    expect(res.status).toBe(400)
    const { html } = await readPage(res)
    expect(html).toContain('<code>invalid_request</code>')
  })

  it('登出确认页写明是哪个应用, 名字经过转义', async () => {
    const b = browser()
    await loginOnce(b, provider, 7)

    const res = await send(b, `/session/end?client_id=${CLIENT_ID}`, 7)

    expect(res.status).toBe(200)
    const { html, heading } = await readPage(res)
    expect(heading).toBe('要同时退出 TouchGal 吗？')
    expect(html).toContain(`你正在退出「${SAFE_CLIENT_NAME}」`)
  })

  it.each([
    { client: true, answer: 'yes', heading: '已退出登录' },
    { client: true, answer: 'no', heading: `已退出「${SAFE_CLIENT_NAME}」` },
    { client: false, answer: 'yes', heading: '已退出登录' },
    // 上游在这一格给的地址与真的退出了相同, 不能照样说「已退出登录」
    { client: false, answer: 'no', heading: '没有退出登录' }
  ] as const)(
    '登出完成页说的与点的一致 (带依赖方: $client, 点: $answer)',
    async ({ client, answer, heading }) => {
      const b = browser()
      await loginOnce(b, provider, 7)

      const confirmed = client
        ? await rpLogout(b, 7, answer)
        : await submitLogoutPage(b, await send(b, '/session/end', 7), 7, answer)
      expect(confirmed.status).toBe(303)
      const done = await send(b, confirmed.headers.get('location') ?? '', 7)

      expect(done.status).toBe(200)
      expect((await readPage(done)).heading).toBe(heading)
    }
  )
})
