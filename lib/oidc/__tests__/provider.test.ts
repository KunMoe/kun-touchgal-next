import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Configuration } from 'oidc-provider'

const { constructed, composed } = vi.hoisted(() => ({
  constructed: [] as { configuration: Configuration }[],
  composed: { count: 0 }
}))

vi.mock('oidc-provider', () => ({
  default: class {
    constructor(
      _issuer: string,
      public configuration: Configuration
    ) {
      constructed.push(this)
    }
    callback() {
      composed.count += 1
      return () => undefined
    }
  }
}))
vi.mock('../adapter', () => ({ createOidcAdapter: vi.fn() }))
vi.mock('../account', () => ({ findAccount: vi.fn() }))
vi.mock('../policy', () => ({ buildKunInteractionPolicy: () => [] }))
vi.mock('../siteLogout', () => ({ registerKunSiteLogout: vi.fn() }))

const slots = globalThis as unknown as Record<symbol, unknown>
const SLOT = Symbol.for('kun.process.oidc')

// 模块再求值一次, 进程级的槽留着: 页面层与 Route Handler 层各有一份本模块
const loadLayer = async () => {
  vi.resetModules()
  return import('~/lib/oidc/provider')
}

beforeEach(() => {
  delete slots[SLOT]
  constructed.length = 0
  composed.count = 0
  vi.stubEnv('OIDC_JWKS', '{"keys":[]}')
  vi.stubEnv('OIDC_COOKIE_KEYS', 'a,b')
  vi.stubEnv('OIDC_SECRET_ENC_KEY', 'k'.repeat(32))
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('OIDC provider: 每个进程一个', () => {
  // 没启用 OIDC 的站点也会加载这个模块: 加载时就构造的话, 缺签名密钥会让页面与路由在加载时失败
  it('只导入不构造', async () => {
    await loadLayer()
    expect(constructed).toHaveLength(0)
  })

  it('多次取到同一个实例, 另一层求值本模块之后也是它', async () => {
    const layerA = await loadLayer()
    const provider = layerA.getOidcProvider()
    expect(layerA.getOidcProvider()).toBe(provider)

    const layerB = await loadLayer()
    expect(layerB).not.toBe(layerA)
    expect(layerB.getOidcProvider()).toBe(provider)
    expect(constructed).toHaveLength(1)
  })

  // callback() 每次调用都重新组合 Koa 中间件: 只组合一次, 两层共用
  it('callback 只组合一次', async () => {
    const layerA = await loadLayer()
    const callback = layerA.getOidcCallback()
    expect(layerA.getOidcCallback()).toBe(callback)

    const layerB = await loadLayer()
    expect(layerB.getOidcCallback()).toBe(callback)
    expect(composed.count).toBe(1)
    expect(constructed).toHaveLength(1)
  })

  it('没配签名密钥时构造失败、不占槽, 配好之后的下一次调用能建出来', async () => {
    vi.stubEnv('OIDC_JWKS', '')
    const { getOidcProvider } = await loadLayer()
    expect(() => getOidcProvider()).toThrow('OIDC_JWKS 未配置')
    expect(Object.hasOwn(slots, SLOT)).toBe(false)
    expect(constructed).toHaveLength(0)

    vi.stubEnv('OIDC_JWKS', '{"keys":[]}')
    expect(getOidcProvider()).toBe(constructed[0])
    expect(constructed).toHaveLength(1)
  })
})

describe('OIDC provider: 配置', () => {
  // 少接一个, 那一种页面就退回上游的英文默认页 (页面本身在 pages.provider.test.ts)
  it('出错页、登出确认页与登出完成页用本站的', async () => {
    const { getOidcProvider } = await loadLayer()
    getOidcProvider()
    const pages = await import('~/lib/oidc/pages')

    const { renderError, features } = constructed[0].configuration
    expect(renderError).toBe(pages.renderOidcError)
    expect(features?.rpInitiatedLogout).toEqual({
      enabled: true,
      logoutSource: pages.renderOidcLogoutConfirm,
      postLogoutSuccessSource: pages.renderOidcLogoutDone
    })
  })
})
