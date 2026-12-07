import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { kunFactoryRedirectConfig } from '~/config/redirect'
import type { KunPublicSiteConfig } from '~/types/api/site'

const { kunFetchGetMock } = vi.hoisted(() => ({ kunFetchGetMock: vi.fn() }))

vi.mock('~/utils/kunFetch', () => ({ kunFetchGet: kunFetchGetMock }))

const FACTORY = {
  enableRedirect: kunFactoryRedirectConfig.enableRedirect,
  excludedDomains: kunFactoryRedirectConfig.excludedDomains
}

const SAVED: KunPublicSiteConfig = {
  externalLink: { enableRedirect: false, excludedDomains: ['example.com'] }
}

// 加载状态是模块级的 (每个文档一份): 每个用例取一份新的模块
const loadStore = () => import('~/store/siteConfigStore')

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  vi.stubGlobal('window', {})
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('siteConfigStore', () => {
  it('取到之前是出厂默认, 而且在调用 ensure 之前不发请求', async () => {
    const store = await loadStore()

    expect(store.getKunExternalLinkPolicy()).toEqual(FACTORY)
    expect(kunFetchGetMock).not.toHaveBeenCalled()
  })

  it('取到之后换成服务端的策略, 之后不再请求', async () => {
    kunFetchGetMock.mockResolvedValue(SAVED)
    const store = await loadStore()

    await store.ensureKunSiteConfig()

    expect(kunFetchGetMock).toHaveBeenCalledWith('/site/config')
    expect(store.getKunExternalLinkPolicy()).toEqual(SAVED.externalLink)

    await store.ensureKunSiteConfig()
    expect(kunFetchGetMock).toHaveBeenCalledTimes(1)
  })

  // 一页上有几十条评论, 每条的富文本挂载时都会调一次
  it('并发的调用只发一个请求', async () => {
    let respond: (value: KunPublicSiteConfig) => void = () => undefined
    kunFetchGetMock.mockReturnValue(
      new Promise<KunPublicSiteConfig>((resolve) => {
        respond = resolve
      })
    )
    const store = await loadStore()

    const first = store.ensureKunSiteConfig()
    const second = store.ensureKunSiteConfig()
    expect(kunFetchGetMock).toHaveBeenCalledTimes(1)
    // 请求在途时读到的仍是出厂默认
    expect(store.getKunExternalLinkPolicy()).toEqual(FACTORY)

    respond(SAVED)
    await Promise.all([first, second])
    expect(store.getKunExternalLinkPolicy()).toEqual(SAVED.externalLink)
  })

  // kunFetch 不抛异常: 断网、非 2xx 与业务失败都是字符串
  it('请求失败时保留出厂默认, 下一次调用重试', async () => {
    kunFetchGetMock.mockResolvedValueOnce('网络连接失败, 请检查网络后重试')
    const store = await loadStore()

    await store.ensureKunSiteConfig()
    expect(store.getKunExternalLinkPolicy()).toEqual(FACTORY)

    kunFetchGetMock.mockResolvedValueOnce(SAVED)
    await store.ensureKunSiteConfig()
    expect(kunFetchGetMock).toHaveBeenCalledTimes(2)
    expect(store.getKunExternalLinkPolicy()).toEqual(SAVED.externalLink)
  })

  it('没有 window (服务端渲染) 时不发请求', async () => {
    vi.unstubAllGlobals()
    const store = await loadStore()

    await store.ensureKunSiteConfig()

    expect(kunFetchGetMock).not.toHaveBeenCalled()
    expect(store.getKunExternalLinkPolicy()).toEqual(FACTORY)
  })
})
