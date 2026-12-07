import { useEffect } from 'react'
import { createStore, useStore } from 'zustand'
import { kunFactoryRedirectConfig } from '~/config/redirect'
import { kunFetchGet } from '~/utils/kunFetch'
import type { KunPublicSiteConfig } from '~/types/api/site'
import type { KunLinkPolicy } from '~/utils/kunLinkNavigation'

// 对所有访客都一样的站点配置在客户端的落点, 现在只有外链策略。它不是访客的数据, 所以不走会话、
// 不进 userStore (游客没有会话, 原来因此永远拿不到后台的设置), 也不持久化: 每个文档在第一次要用
// 的时候取一次 GET /api/site/config (浏览器按它的 max-age 缓存), 取到之前与取不到时用出厂默认。
// 只有渲染外链的组件会触发这次请求, 根布局里不挂 loader (没有外链的页面不该多一个请求)。
// 这里只放外链策略, 不是通用的配置注册表; 跳转页的倒计时秒数不在这里 (见 types/api/site.ts)
const kunSiteConfigStore = createStore<KunPublicSiteConfig>()(() => ({
  externalLink: {
    enableRedirect: kunFactoryRedirectConfig.enableRedirect,
    excludedDomains: kunFactoryRedirectConfig.excludedDomains
  }
}))

let isLoaded = false
let pending: Promise<void> | null = null

// 应答里的外链策略形状对不对。页面上每一条外链都拿它去判, 所以 2xx 的应答也不照单全收 (中间层
// 回的别的 JSON、新旧构建并存时形状不同的应答): 缺了它渲染外链的组件会抛错, 开关不是布尔值
// 则所有外链都绕过跳转页
const isLinkPolicy = (value: unknown): value is KunLinkPolicy => {
  const policy = value as Partial<KunLinkPolicy> | null | undefined
  return (
    typeof policy?.enableRedirect === 'boolean' &&
    Array.isArray(policy.excludedDomains) &&
    policy.excludedDomains.every((domain) => typeof domain === 'string')
  )
}

// 确保配置在加载: 同一时刻只发一个请求, 取到之后不再发; 失败 (kunFetch 以字符串回报) 或应答的
// 形状不对时保留出厂默认, 下一次调用重试。服务端渲染时不发请求
export const ensureKunSiteConfig = (): Promise<void> => {
  if (isLoaded || typeof window === 'undefined') {
    return Promise.resolve()
  }

  pending ??= kunFetchGet<KunPublicSiteConfig>('/site/config')
    .then((res) => {
      const externalLink = typeof res === 'string' ? null : res?.externalLink
      if (isLinkPolicy(externalLink)) {
        kunSiteConfigStore.setState({ externalLink })
        isLoaded = true
      }
    })
    .finally(() => {
      pending = null
    })
  return pending
}

// 渲染期要用外链策略的组件用它 (KunExternalLink): 挂载之后确保配置在加载, 取到了就重渲染。
// 服务端渲染与水合用的都是出厂默认 (zustand 拿初始状态当服务端快照), 两边的输出一致
export const useKunExternalLinkPolicy = (): KunLinkPolicy => {
  useEffect(() => {
    void ensureKunSiteConfig()
  }, [])

  return useStore(kunSiteConfigStore, (state) => state.externalLink)
}

// 事件发生的那一刻读当前值, 不订阅 (KunRichText 的事件委托)
export const getKunExternalLinkPolicy = (): KunLinkPolicy =>
  kunSiteConfigStore.getState().externalLink
