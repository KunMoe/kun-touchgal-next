import type { KunLinkPolicy } from '~/utils/kunLinkNavigation'

// GET /api/site/config 的应答: 对所有访客都一样的站点配置, 不随会话变。现在只有外链策略。
// 这里刻意没有跳转页的倒计时秒数: 它由 /redirect 的服务端渲染作为 prop 下发 (倒计时在挂载那一刻
// 采样, 等不到客户端取数), 类型里不带它, 「倒计时从客户端 store 读」就写不出来
export interface KunPublicSiteConfig {
  externalLink: KunLinkPolicy
}
