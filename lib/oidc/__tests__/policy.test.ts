import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KoaContextWithOIDC } from 'oidc-provider'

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

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { errors } from 'oidc-provider'
import { kunLog } from '~/lib/log.server'
import {
  buildKunInteractionPolicy,
  checkSiteSession,
  SITE_SESSION_CHECK_REASON,
  SITE_SESSION_UNAVAILABLE_DESCRIPTION
} from '~/lib/oidc/policy'

const TOKEN_COOKIE = 'kun-galgame-patch-moe-token'

const sessionOf = (uid: number) => ({
  kind: 'authenticated',
  payload: { iss: '', aud: '', jti: 'j', uid, name: 'kun', role: 1 },
  user: { id: uid, name: 'kun', role: 1, status: 0, blocked_tag_ids: [] }
})

interface FakeCtxInput {
  accountId?: string
  account?: boolean
  resumedLogin?: boolean
  cookie?: string
  // 依赖方不许弹交互 (prompt=none)
  promptNone?: boolean
}

const fakeCtx = ({
  accountId,
  account = true,
  resumedLogin = false,
  cookie = '',
  promptNone = false
}: FakeCtxInput) =>
  ({
    get: (name: string) => (name.toLowerCase() === 'cookie' ? cookie : ''),
    oidc: {
      session: { accountId },
      account: account && accountId ? { accountId } : undefined,
      result: resumedLogin ? { login: { accountId } } : undefined,
      promptPending: (name: string) => promptNone && name === 'none'
    }
  }) as unknown as KoaContextWithOIDC

describe('checkSiteSession', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('没有 provider 会话时不拦, 交给上游 no_session', async () => {
    expect(await checkSiteSession(fakeCtx({}))).toBe(false)
    expect(resolveKunSiteSessionMock).not.toHaveBeenCalled()
  })

  it('provider 会话的账号载不到 (封禁 / 删号) 时要求登录, 不读站点会话', async () => {
    const ctx = fakeCtx({
      accountId: '7',
      account: false,
      cookie: `${TOKEN_COOKIE}=good`
    })

    expect(await checkSiteSession(ctx)).toBe(true)
    expect(resolveKunSiteSessionMock).not.toHaveBeenCalled()
  })

  it('账号载不到时即使正处在 login 交互的回跳里也要求登录', async () => {
    const ctx = fakeCtx({ accountId: '7', account: false, resumedLogin: true })

    expect(await checkSiteSession(ctx)).toBe(true)
  })

  it('刚完成 login 交互回到授权端点时不再复判', async () => {
    const ctx = fakeCtx({ accountId: '7', resumedLogin: true })

    expect(await checkSiteSession(ctx)).toBe(false)
    expect(resolveKunSiteSessionMock).not.toHaveBeenCalled()
  })

  it('请求不带站点 cookie (站点已登出) 时要求登录', async () => {
    expect(await checkSiteSession(fakeCtx({ accountId: '7' }))).toBe(true)
    expect(resolveKunSiteSessionMock).not.toHaveBeenCalled()
  })

  it('站点会话失效 (被吊销或过期) 时要求登录', async () => {
    resolveKunSiteSessionMock.mockResolvedValue({ kind: 'anonymous' })

    const ctx = fakeCtx({ accountId: '7', cookie: `${TOKEN_COOKIE}=revoked` })

    expect(await checkSiteSession(ctx)).toBe(true)
    expect(resolveKunSiteSessionMock).toHaveBeenCalledWith('revoked')
  })

  it('站点登录的是另一个账号 (共享设备换人) 时要求登录', async () => {
    resolveKunSiteSessionMock.mockResolvedValue(sessionOf(8))

    const ctx = fakeCtx({ accountId: '7', cookie: `${TOKEN_COOKIE}=good` })

    expect(await checkSiteSession(ctx)).toBe(true)
  })

  it('站点会话不可用 (Redis 或库没给出答复) 时要求登录交互, 不凭旧会话放行 (fail-closed), 并记一条日志', async () => {
    const cause = new Error('redis down')
    resolveKunSiteSessionMock.mockResolvedValue({ kind: 'unavailable', cause })

    const ctx = fakeCtx({ accountId: '7', cookie: `${TOKEN_COOKIE}=good` })

    expect(await checkSiteSession(ctx)).toBe(true)
    expect(kunLog).toHaveBeenCalledTimes(1)
    expect(kunLog).toHaveBeenCalledWith(
      'auth.session_unavailable',
      { source: 'oidc' },
      cause
    )
  })

  it('站点会话解析抛错时同样要求登录交互', async () => {
    resolveKunSiteSessionMock.mockRejectedValue(new Error('redis down'))

    const ctx = fakeCtx({ accountId: '7', cookie: `${TOKEN_COOKIE}=good` })

    expect(await checkSiteSession(ctx)).toBe(true)
  })

  // 没拿到答复不是「未登录」: 依赖方不许弹交互时, 回给它的不能是 login_required
  it.each([
    [
      '解析器回不可用',
      () =>
        resolveKunSiteSessionMock.mockResolvedValue({
          kind: 'unavailable',
          cause: new Error('redis down')
        })
    ],
    [
      '解析器抛错',
      () => resolveKunSiteSessionMock.mockRejectedValue(new Error('redis down'))
    ]
  ])(
    'prompt=none 而站点会话不可用 (%s) 时抛 temporarily_unavailable',
    async (_label, arrange) => {
      arrange()
      const ctx = fakeCtx({
        accountId: '7',
        cookie: `${TOKEN_COOKIE}=good`,
        promptNone: true
      })

      const error = await checkSiteSession(ctx).catch((caught) => caught)

      expect(error).toBeInstanceOf(errors.TemporarilyUnavailable)
      expect(error).toMatchObject({
        error: 'temporarily_unavailable',
        error_description: SITE_SESSION_UNAVAILABLE_DESCRIPTION,
        // 对依赖方可见: 上游只把 expose 的错误原样带回去, 其余一律说成 server_error
        expose: true
      })
      expect(kunLog).toHaveBeenCalledWith(
        'auth.session_unavailable',
        { source: 'oidc' },
        expect.any(Error)
      )
    }
  )

  // RFC 6749 4.1.2.1: error_description 只许 %x20-21 / %x23-5B / %x5D-7E
  it('回给依赖方的说明只用 RFC 6749 允许的 ASCII 字符', () => {
    expect(SITE_SESSION_UNAVAILABLE_DESCRIPTION).toMatch(
      /^[\x20-\x21\x23-\x5B\x5D-\x7E]+$/
    )
  })

  it.each([
    ['会话已失效', () => ({ kind: 'anonymous' })],
    ['登录的是另一个账号', () => sessionOf(8)]
  ])(
    'prompt=none 而站点%s时照旧要求登录 (上游回 login_required), 不抛错, 不记日志',
    async (_label, session) => {
      resolveKunSiteSessionMock.mockResolvedValue(session())
      const ctx = fakeCtx({
        accountId: '7',
        cookie: `${TOKEN_COOKIE}=good`,
        promptNone: true
      })

      expect(await checkSiteSession(ctx)).toBe(true)
      expect(kunLog).not.toHaveBeenCalled()
    }
  )

  it('prompt=none 而两边是同一个账号时不弹交互', async () => {
    resolveKunSiteSessionMock.mockResolvedValue(sessionOf(7))
    const ctx = fakeCtx({
      accountId: '7',
      cookie: `${TOKEN_COOKIE}=good`,
      promptNone: true
    })

    expect(await checkSiteSession(ctx)).toBe(false)
  })

  it('两边是同一个账号时不弹交互', async () => {
    resolveKunSiteSessionMock.mockResolvedValue(sessionOf(7))

    const ctx = fakeCtx({
      accountId: '7',
      cookie: `other=1; ${TOKEN_COOKIE}=good`
    })

    expect(await checkSiteSession(ctx)).toBe(false)
    expect(resolveKunSiteSessionMock).toHaveBeenCalledWith('good')
  })
})

describe('buildKunInteractionPolicy', () => {
  it('检查挂在 login prompt 上 (排在 consent 之前), 错误码是 login_required', () => {
    const policy = buildKunInteractionPolicy()

    expect(policy.map((prompt) => prompt.name)).toEqual(['login', 'consent'])
    const check = policy.get('login')?.checks.get(SITE_SESSION_CHECK_REASON)
    expect(check?.error).toBe('login_required')
    expect(check?.check).toBe(checkSiteSession)
  })

  it('上游默认的 login 检查原样保留', () => {
    const reasons = buildKunInteractionPolicy()
      .get('login')
      ?.checks.map((check) => check.reason)

    expect(reasons).toEqual([
      'login_prompt',
      'no_session',
      'max_age',
      'id_token_hint',
      'claims_id_token_sub_value',
      'essential_acrs',
      'essential_acr',
      SITE_SESSION_CHECK_REASON
    ])
  })
})
