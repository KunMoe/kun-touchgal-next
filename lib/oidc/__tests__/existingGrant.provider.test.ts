import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import type Provider from 'oidc-provider'
import type { Server } from 'node:http'

// loadKunExistingGrant 在真实 oidc-provider 上: 会话里的 grantId 指向的 Grant 不在了
// (过期与撤销都是 Grant.find 返回空, 这里直接销毁它) 之后, 一方应用照样免同意, 第三方回到同意屏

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

import { buildKunInteractionPolicy } from '~/lib/oidc/policy'
import {
  authorizeUrl,
  buildProvider,
  follow,
  loginOnce,
  siteSessionResolver,
  startServer,
  THIRD_PARTY_CLIENT_ID,
  type Browser
} from './_providerHarness'

const accounts = new Set<string>()
const siteSessions = new Set<number>()

describe('既有 grant × 真实 oidc-provider', () => {
  let provider: Provider
  let server: Server
  let base: string
  // 每次保存的 Grant 的 jti, 按保存顺序
  const saved: string[] = []
  const browser = (): Browser => ({ base, jar: new Map() })

  const destroyGrant = async (jti: string) => {
    const grant = await provider.Grant.find(jti)
    expect(grant).toBeTruthy()
    await grant?.destroy()
  }

  beforeAll(async () => {
    provider = buildProvider(buildKunInteractionPolicy(), accounts, (p) => {
      p.on('grant.saved', (grant: { jti: string }) => saved.push(grant.jti))
    })
    ;({ server, base } = await startServer(provider))
  })

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve))
  })

  beforeEach(() => {
    vi.resetAllMocks()
    saved.length = 0
    accounts.clear()
    accounts.add('7')
    siteSessions.clear()
    siteSessions.add(7)
    resolveKunSiteSessionMock.mockImplementation(
      siteSessionResolver(siteSessions)
    )
  })

  it('一方应用: grant 还在时复用它, 不另建', async () => {
    const b = browser()
    await loginOnce(b, provider, 7)
    expect(saved).toHaveLength(1)

    expect(await follow(b, authorizeUrl(), 7, provider)).toEqual({
      kind: 'code',
      sub: '7'
    })
    expect(saved).toHaveLength(1)
  })

  // Grant 14 天后过期, provider 会话却每次授权都续满 14 天: 会话里留着陈旧的 grantId
  it('一方应用: grant 过期或被撤销之后照样零交互签发, 新 grant 替换掉陈旧的 id', async () => {
    const b = browser()
    await loginOnce(b, provider, 7)
    const [stale] = saved
    await destroyGrant(stale)

    expect(await follow(b, authorizeUrl(), 7, provider)).toEqual({
      kind: 'code',
      sub: '7'
    })
    expect(saved).toHaveLength(2)
    const [, fresh] = saved
    expect(fresh).not.toBe(stale)

    // 会话已指向新 grant: 再授权复用它, 不再新建
    expect(await follow(b, authorizeUrl(), 7, provider)).toEqual({
      kind: 'code',
      sub: '7'
    })
    expect(saved).toHaveLength(2)
  })

  it('第三方应用: 没有 grant 时要同意, grant 不在了之后回到同意屏', async () => {
    const b = browser()
    const third = authorizeUrl('', THIRD_PARTY_CLIENT_ID)
    const first = await follow(b, third, 7, provider)
    expect(first.kind).toBe('interaction')
    if (first.kind !== 'interaction') {
      return
    }
    const consent = await follow(
      b,
      `/interaction/${first.uid}/login?as=7`,
      7,
      provider
    )
    expect(consent).toMatchObject({
      kind: 'consent',
      reasons: expect.arrayContaining(['op_scopes_missing']) as string[]
    })
    if (consent.kind !== 'consent') {
      return
    }
    expect(
      await follow(b, `/interaction/${consent.uid}/consent`, 7, provider)
    ).toEqual({ kind: 'code', sub: '7' })
    expect(saved).toHaveLength(1)
    expect(await follow(b, third, 7, provider)).toEqual({
      kind: 'code',
      sub: '7'
    })

    await destroyGrant(saved[0])

    expect(await follow(b, third, 7, provider)).toMatchObject({
      kind: 'consent',
      reasons: expect.arrayContaining(['op_scopes_missing']) as string[]
    })
    expect(saved).toHaveLength(1)
  })
})
