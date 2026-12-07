import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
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

  // 2xx 的应答也不照单全收: 没有 externalLink 的话渲染外链的组件会抛错, 开关不是布尔值则所有
  // 外链都绕过跳转页。形状不对与请求失败同样处理: 保留出厂默认, 不算取到, 下一次重试
  it.each([
    ['空对象', {}],
    ['null', null],
    ['externalLink 是空对象', { externalLink: {} }],
    [
      '开关不是布尔值',
      { externalLink: { enableRedirect: 'false', excludedDomains: [] } }
    ],
    ['排除列表不是数组', { externalLink: { enableRedirect: false } }],
    [
      '排除列表里有不是字符串的项',
      { externalLink: { enableRedirect: true, excludedDomains: [null] } }
    ]
  ])(
    '应答的形状不对 (%s) 时保留出厂默认, 下一次调用重试',
    async (_name, body) => {
      kunFetchGetMock.mockResolvedValueOnce(body)
      const store = await loadStore()

      await expect(store.ensureKunSiteConfig()).resolves.toBeUndefined()
      expect(store.getKunExternalLinkPolicy()).toEqual(FACTORY)

      kunFetchGetMock.mockResolvedValueOnce(SAVED)
      await store.ensureKunSiteConfig()
      expect(kunFetchGetMock).toHaveBeenCalledTimes(2)
      expect(store.getKunExternalLinkPolicy()).toEqual(SAVED.externalLink)
    }
  )
})

// 这个 store 不在根布局里加载: 只有渲染外链的组件去触发。哪个消费点漏了这一步, 它那里的链接就
// 永远停在出厂默认 (后台的设置对游客不生效, 正是这次要修的), 而上面的用例全都照样通过。
// 这里没有 DOM 测试层, 接线只能从源码看
describe('外链策略的两个消费点都会触发加载', () => {
  const read = (relative: string) =>
    readFileSync(
      fileURLToPath(new URL(`../../${relative}`, import.meta.url)),
      'utf-8'
    ).replace(/\r\n/g, '\n')

  it('useKunExternalLinkPolicy 在 effect 里调 ensureKunSiteConfig', () => {
    expect(read('store/siteConfigStore.ts')).toContain(
      '  useEffect(() => {\n    void ensureKunSiteConfig()\n  }, [])'
    )
  })

  it('KunExternalLink 经 useKunExternalLinkPolicy 取策略', () => {
    const source = read('components/kun/external-link/ExternalLink.tsx')

    expect(source).toContain('const policy = useKunExternalLinkPolicy()')
    expect(source).toContain('resolveKunLinkNavigation(link, policy)')
  })

  it('KunRichText 挂载时调 ensureKunSiteConfig, 事件里读 getKunExternalLinkPolicy', () => {
    const source = read('components/kun/rich-text/KunRichText.tsx')

    expect(source).toContain('    void ensureKunSiteConfig()\n')
    expect(source).toContain('getKunExternalLinkPolicy()')
    expect(source).not.toContain('~/store/userStore')
  })
})
