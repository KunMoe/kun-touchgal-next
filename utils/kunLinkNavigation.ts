import {
  getHttpUrlHostname,
  isHostnameExcluded,
  isRedirectableUrl,
  sanitizeUserHref
} from '~/utils/safeUrl'

// 站点的外链策略: 后台外链跳转设置里的两项, 对所有访客都一样 (客户端经 store/siteConfigStore.ts 取)
export interface KunLinkPolicy {
  enableRedirect: boolean
  excludedDomains: readonly string[]
}

export interface KunLinkNavigation {
  href: string
  openInNewTab: boolean
}

// 用户内容里的一条链接实际该去哪, 全站只在这里判一次 (KunExternalLink 与 KunRichText 都读它):
// 带主机的 http(s) 地址按设置经 /redirect 跳转页, 关掉跳转页时改为新标签打开;
// 站内路径、页内 # 与 mailto / magnet 这类地址原样保留。
// null 表示地址不可用 (协议不在白名单里、空串或带控制字符), 调用方不得让它可点
export const resolveKunLinkNavigation = (
  rawHref: string,
  policy: KunLinkPolicy
): KunLinkNavigation | null => {
  const href = sanitizeUserHref(rawHref)
  if (!href) {
    return null
  }

  const isRedirectable = isRedirectableUrl(href)
  const hostname = getHttpUrlHostname(href)
  const isExcluded = hostname
    ? isHostnameExcluded(hostname, policy.excludedDomains)
    : false

  return {
    href:
      isRedirectable && policy.enableRedirect && !isExcluded
        ? `/redirect?url=${encodeURIComponent(href)}`
        : href,
    openInNewTab: isRedirectable && !policy.enableRedirect
  }
}
