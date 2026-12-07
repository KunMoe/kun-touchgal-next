import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { getRedirectConfigOrFactory } from '~/app/api/admin/setting/redirect/getRedirectConfig'
import { KUN_PUBLIC_SITE_CONFIG_CACHE_CONTROL } from '~/config/cache'
import type { KunPublicSiteConfig } from '~/types/api/site'

// 运行期读 Redis / 库: 不声明的话 next build 可能把这个 GET 预渲染成静态文件, 值冻结在构建那一刻
export const dynamic = 'force-dynamic'

// 对所有访客都一样的站点配置 (现在只有外链策略)。游客也要用, 所以不读会话; 应答不随请求变,
// 所以让浏览器缓存。只挑出要公开的字段, 不把后台设置整行回出去; 读不到设置时回出厂默认,
// 不让页面上的链接因此失去策略
export const GET = kunRoute.get({
  auth: 'public',
  handler: async () => {
    const { enableRedirect, excludedDomains } =
      await getRedirectConfigOrFactory()

    return NextResponse.json<KunPublicSiteConfig>(
      { externalLink: { enableRedirect, excludedDomains } },
      { headers: { 'Cache-Control': KUN_PUBLIC_SITE_CONFIG_CACHE_CONTROL } }
    )
  }
})
