import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errors } from 'oidc-provider'

const {
  findAccountMock,
  verifyHeaderCookieMock,
  viewerSessionOfRequestMock,
  getOidcProviderMock,
  buildRequestBridgeMock,
  interactionFinishedMock,
  interactionDetailsMock,
  grantFindMock,
  grantSaveMock,
  grantAddOIDCScopeMock,
  grantAddOIDCClaimsMock,
  grantAddResourceScopeMock
} = vi.hoisted(() => ({
  findAccountMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  viewerSessionOfRequestMock: vi.fn(),
  getOidcProviderMock: vi.fn(),
  buildRequestBridgeMock: vi.fn(),
  interactionFinishedMock: vi.fn(),
  interactionDetailsMock: vi.fn(),
  grantFindMock: vi.fn(),
  grantSaveMock: vi.fn(),
  grantAddOIDCScopeMock: vi.fn(),
  grantAddOIDCClaimsMock: vi.fn(),
  grantAddResourceScopeMock: vi.fn()
}))

vi.mock('next/server', () => ({
  NextResponse: class extends Response {
    static json(body: unknown, init?: ResponseInit) {
      return new Response(JSON.stringify(body), init)
    }
  }
}))

vi.mock('~/lib/oidc/provider', () => ({
  getOidcProvider: getOidcProviderMock
}))

vi.mock('~/lib/oidc/account', () => ({
  findAccount: findAccountMock
}))

vi.mock('~/lib/oidc/webToNode', () => ({
  buildRequestBridge: buildRequestBridgeMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

// 这个请求的会话结论; 默认没有 (resetAllMocks 之后回 undefined), 即不是「不可用」
vi.mock('~/server/viewer/fromRequest', () => ({
  viewerSessionOfRequest: viewerSessionOfRequestMock
}))

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { GET, POST } from '~/app/oidc/interaction/[uid]/confirm/route'
import { kunLog } from '~/lib/log.server'

class GrantMock {
  static find = grantFindMock
  addOIDCScope = grantAddOIDCScopeMock
  addOIDCClaims = grantAddOIDCClaimsMock
  addResourceScope = grantAddResourceScopeMock
  save = grantSaveMock

  constructor(public initArgs: unknown) {}
}

// 自托管下 handler 拿到的 req.url 就是这个样子: 主机是进程的监听地址, 不是用户访问的域名
const confirmUrl = 'http://localhost:3000/oidc/interaction/uid123/confirm'
// 路由自己发的重定向 (回交互页、去登录页) 是相对地址, 由浏览器按当前的源解析 (X07-09)
const interactionPath = '/oidc/interaction/uid123'
const loginPath = '/login?from=%2Foidc%2Finteraction%2Fuid123'
// provider 经 bridge 给出的续跳地址, 原样透传
const resumeUrl = 'https://sso.kun.test/oidc/auth/uid123'

const createBridge = () => ({
  req: { push: vi.fn() },
  res: {},
  bodyBuffer: null,
  toResponse: () =>
    new Response(null, { status: 303, headers: { location: resumeUrl } })
})

const routeContext = (uid = 'uid123') => ({
  params: Promise.resolve({ uid })
})

// 时间轴 (秒): 站点登录 → 交互创建 → 此刻
const SITE_LOGIN_IAT = 1_700_000_000
const INTERACTION_IAT = SITE_LOGIN_IAT + 3600
const NOW = INTERACTION_IAT + 10

const loginDetails = (
  reasons: string[],
  details: Record<string, unknown> = {}
) => ({
  iat: INTERACTION_IAT,
  prompt: { name: 'login', reasons, details },
  params: { client_id: 'client-1' }
})

const getRequest = (url = confirmUrl) =>
  new Request(url) as unknown as Parameters<typeof GET>[0]

const postRequest = (url = confirmUrl) =>
  new Request(url, { method: 'POST' }) as unknown as Parameters<typeof POST>[0]

describe('OIDC confirm route GET', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    getOidcProviderMock.mockReturnValue({
      interactionFinished: interactionFinishedMock,
      interactionDetails: interactionDetailsMock,
      Grant: GrantMock
    })
    buildRequestBridgeMock.mockResolvedValue(createBridge())
    // 交互创建于 INTERACTION_IAT, 只因为 provider 会话缺失而要登录
    interactionDetailsMock.mockResolvedValue(loginDetails(['no_session']))
    findAccountMock.mockResolvedValue({ accountId: '7' })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW * 1000)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('未登录时重定向到登录页并携带 from', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    const res = await GET(getRequest(), routeContext())

    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe(loginPath)
    expect(interactionFinishedMock).not.toHaveBeenCalled()
  })

  // req.url 的主机是监听地址: 拿它当基址拼出来的 Location 会把浏览器带到 localhost:3000
  it('回到本站的重定向不带 req.url 的主机', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const login = await GET(getRequest(), routeContext())
    expect(login.headers.get('location')).not.toContain('localhost')

    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, iat: SITE_LOGIN_IAT })
    interactionDetailsMock.mockRejectedValue(
      new errors.SessionNotFound('interaction session not found')
    )
    const expired = await GET(getRequest(), routeContext())
    expect(expired.headers.get('location')).toBe(interactionPath)
  })

  // 路由参数是解码过的: 非 Latin-1 字符或换行原样进 Location 会让应答构造不出来 (500)
  it.each([
    ['你', '/oidc/interaction/%E4%BD%A0'],
    ['a\r\nSet-Cookie: x=1', '/oidc/interaction/a%0D%0ASet-Cookie%3A%20x%3D1'],
    ['a/b?c#d', '/oidc/interaction/a%2Fb%3Fc%23d']
  ])('uid 为 %j 时 Location 里是编码后的路径段', async (uid, path) => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, iat: SITE_LOGIN_IAT })
    interactionDetailsMock.mockRejectedValue(
      new errors.SessionNotFound('interaction session not found')
    )
    const expired = await GET(getRequest(), routeContext(uid))
    expect(expired.status).toBe(303)
    expect(expired.headers.get('location')).toBe(path)

    verifyHeaderCookieMock.mockResolvedValue(null)
    const login = await GET(getRequest(), routeContext(uid))
    expect(login.headers.get('location')).toBe(
      `/login?from=${encodeURIComponent(path)}`
    )

    const posted = await POST(postRequest(), routeContext(uid))
    expect(posted.status).toBe(303)
    expect(posted.headers.get('location')).toBe(path)
  })

  it('已登录时以 accountId 与站点登录时刻完成 login 交互并透传 303', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, iat: SITE_LOGIN_IAT })
    interactionFinishedMock.mockResolvedValue(undefined)

    const res = await GET(getRequest(), routeContext())

    expect(interactionFinishedMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      { login: { accountId: '7', ts: SITE_LOGIN_IAT } }
    )
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe(resumeUrl)
  })

  it('令牌带 auth_time 时以它为认证时刻 (重签过的令牌 iat 比登录晚)', async () => {
    verifyHeaderCookieMock.mockResolvedValue({
      uid: 7,
      auth_time: SITE_LOGIN_IAT,
      iat: INTERACTION_IAT + 5
    })
    interactionDetailsMock.mockResolvedValue(loginDetails(['login_prompt']))

    const res = await GET(getRequest(), routeContext())

    // 认证发生在交互开始之前: 即使令牌是交互之后重签的, prompt=login 也要重新登录
    expect(res.headers.get('location')).toBe(loginPath)
    expect(interactionFinishedMock).not.toHaveBeenCalled()
  })

  it('站点会话仍判为有效但 provider 认不出这个账号 (刚封禁): 以 access_denied 结束, 不写 login 结果', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, iat: SITE_LOGIN_IAT })
    findAccountMock.mockResolvedValue(undefined)
    interactionFinishedMock.mockResolvedValue(undefined)

    const res = await GET(getRequest(), routeContext())

    expect(findAccountMock).toHaveBeenCalledWith(expect.anything(), '7')
    expect(interactionFinishedMock).toHaveBeenCalledTimes(1)
    expect(interactionFinishedMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ error: 'access_denied' })
    )
    expect(res.status).toBe(303)
  })

  it('interaction 读不到时同样回落到 interaction 页', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, iat: SITE_LOGIN_IAT })
    interactionDetailsMock.mockRejectedValue(
      new errors.SessionNotFound('interaction session not found')
    )

    const res = await GET(getRequest(), routeContext())

    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe(interactionPath)
    expect(interactionFinishedMock).not.toHaveBeenCalled()
  })

  it.each([
    [
      'prompt=login, 交互开始前登录的站点会话',
      ['login_prompt'],
      {},
      SITE_LOGIN_IAT
    ],
    [
      'max_age 已超出, 交互开始前登录的站点会话',
      ['max_age'],
      { max_age: 60 },
      SITE_LOGIN_IAT
    ]
  ])('%s: 转登录页重新登录', async (_label, reasons, details, iat) => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, iat })
    interactionDetailsMock.mockResolvedValue(loginDetails(reasons, details))

    const res = await GET(getRequest(), routeContext())

    expect(res.headers.get('location')).toBe(loginPath)
    expect(interactionFinishedMock).not.toHaveBeenCalled()
  })

  it.each([
    [
      'prompt=login, 交互开始后重新登录过',
      ['login_prompt'],
      {},
      INTERACTION_IAT
    ],
    [
      'max_age 已超出, 但交互开始后重新登录过',
      ['max_age'],
      { max_age: 0 },
      INTERACTION_IAT + 5
    ],
    [
      'max_age 之内的站点会话',
      ['max_age'],
      { max_age: NOW - SITE_LOGIN_IAT },
      SITE_LOGIN_IAT
    ]
  ])('%s: 直接完成 login 交互', async (_label, reasons, details, iat) => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, iat })
    interactionDetailsMock.mockResolvedValue(loginDetails(reasons, details))
    interactionFinishedMock.mockResolvedValue(undefined)

    const res = await GET(getRequest(), routeContext())

    expect(interactionFinishedMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      { login: { accountId: '7', ts: iat } }
    )
    expect(res.status).toBe(303)
  })

  it('interaction 已被消费时回落到 interaction 页而非 500', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7 })
    interactionFinishedMock.mockRejectedValue(
      new errors.SessionNotFound('interaction session not found')
    )

    const res = await GET(getRequest(), routeContext())

    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe(interactionPath)
  })

  it('非 SessionNotFound 错误继续抛出', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7 })
    interactionFinishedMock.mockRejectedValue(new Error('boom'))

    await expect(GET(getRequest(), routeContext())).rejects.toThrow('boom')
  })
})

describe('OIDC confirm route POST', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    getOidcProviderMock.mockReturnValue({
      interactionFinished: interactionFinishedMock,
      interactionDetails: interactionDetailsMock,
      Grant: GrantMock
    })
    buildRequestBridgeMock.mockResolvedValue(createBridge())
    // 站点会话与 SSO 会话是同一个账号
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7 })
  })

  it('interaction 已被消费时回落到 interaction 页而非 500', async () => {
    interactionDetailsMock.mockRejectedValue(
      new errors.SessionNotFound('interaction session not found')
    )

    const res = await POST(postRequest(), routeContext())

    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe(interactionPath)
    expect(interactionFinishedMock).not.toHaveBeenCalled()
  })

  it('同意授权时创建 Grant 并以 grantId 完成 consent 交互', async () => {
    interactionDetailsMock.mockResolvedValue({
      session: { accountId: '7' },
      grantId: undefined,
      prompt: {
        details: {
          missingOIDCScope: ['openid', 'profile'],
          missingOIDCClaims: ['email'],
          missingResourceScopes: { 'urn:api': ['read', 'write'] }
        }
      },
      params: { client_id: 'client-1' }
    })
    grantSaveMock.mockResolvedValue('grant-new-1')
    interactionFinishedMock.mockResolvedValue(undefined)

    const res = await POST(postRequest(), routeContext())

    expect(grantAddOIDCScopeMock).toHaveBeenCalledWith('openid profile')
    expect(grantAddOIDCClaimsMock).toHaveBeenCalledWith(['email'])
    expect(grantAddResourceScopeMock).toHaveBeenCalledWith(
      'urn:api',
      'read write'
    )
    expect(interactionFinishedMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      { consent: { grantId: 'grant-new-1' } },
      { mergeWithLastSubmission: true }
    )
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe(resumeUrl)
  })

  it('取消授权时以 access_denied 完成交互', async () => {
    interactionDetailsMock.mockResolvedValue({
      session: { accountId: '7' },
      grantId: undefined,
      prompt: { details: {} },
      params: { client_id: 'client-1' }
    })

    const res = await POST(
      postRequest(`${confirmUrl}?error=access_denied`),
      routeContext()
    )

    expect(interactionFinishedMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ error: 'access_denied' })
    )
    expect(grantSaveMock).not.toHaveBeenCalled()
    expect(res.status).toBe(303)
  })

  it.each([
    ['站点已登出', null],
    ['站点换成了另一个账号', { uid: 8 }]
  ])('%s时不建 Grant, 以 login_required 结束交互', async (_label, viewer) => {
    verifyHeaderCookieMock.mockResolvedValue(viewer)
    interactionDetailsMock.mockResolvedValue({
      session: { accountId: '7' },
      grantId: undefined,
      prompt: { details: { missingOIDCScope: ['openid'] } },
      params: { client_id: 'client-1' }
    })
    interactionFinishedMock.mockResolvedValue(undefined)

    const res = await POST(postRequest(), routeContext())

    expect(grantSaveMock).not.toHaveBeenCalled()
    expect(grantFindMock).not.toHaveBeenCalled()
    expect(interactionFinishedMock).toHaveBeenCalledTimes(1)
    expect(interactionFinishedMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ error: 'login_required' })
    )
    expect(res.status).toBe(303)
  })

  // 没拿到站点会话的答复不是「登录态已变化」: 以 login_required 结束会把这次交互消费掉,
  // 用户得回依赖方重新发起。原生表单的提交, 所以回同意页 (带 unavailable, 页面据此给提示)
  it('站点会话不可用时 303 回同意页, 不建 Grant, 不结束交互', async () => {
    const cause = new Error('redis down')
    verifyHeaderCookieMock.mockResolvedValue(null)
    viewerSessionOfRequestMock.mockResolvedValue({ kind: 'unavailable', cause })
    interactionDetailsMock.mockResolvedValue({
      session: { accountId: '7' },
      grantId: undefined,
      prompt: { details: { missingOIDCScope: ['openid'] } },
      params: { client_id: 'client-1' }
    })

    const res = await POST(postRequest(), routeContext())

    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe(`${interactionPath}?unavailable=1`)
    expect(interactionFinishedMock).not.toHaveBeenCalled()
    expect(grantSaveMock).not.toHaveBeenCalled()
    expect(grantFindMock).not.toHaveBeenCalled()
    expect(kunLog).toHaveBeenCalledWith(
      'auth.session_unavailable',
      { source: 'route' },
      cause
    )
  })

  it('取消授权不看站点会话: 不可用时照样以 access_denied 结束', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    viewerSessionOfRequestMock.mockResolvedValue({
      kind: 'unavailable',
      cause: new Error('redis down')
    })
    interactionDetailsMock.mockResolvedValue({
      session: { accountId: '7' },
      grantId: undefined,
      prompt: { details: {} },
      params: { client_id: 'client-1' }
    })

    const res = await POST(
      postRequest(`${confirmUrl}?error=access_denied`),
      routeContext()
    )

    expect(interactionFinishedMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ error: 'access_denied' })
    )
    expect(res.status).toBe(303)
  })
})
