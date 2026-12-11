import type { AdminDlsiteConfig } from '~/types/api/admin'

// 游戏条目的正版购买入口: 页头「购买」菜单 (components/patch/header/button/BuyButton.tsx) 的每一项
// 都从这里出。地址由条目上的三个字段 (dlsite_code、steam_id、official_link) 与后台的 DLsite 推广
// 设置拼出, 不从简介的 markdown 里找。纯模块: 服务端在 app/[id]/page.tsx 里算好, 把结果当 prop
// 下发 (推广设置对所有访客都一样, 游客没有会话, 不经会话也不经客户端 store 取)

export type PatchPurchaseLinkKind = 'coupon' | 'dlsite' | 'steam' | 'official'

export interface PatchPurchaseLink {
  kind: PatchPurchaseLinkKind
  href: string
}

// 三个字段都可缺省: 发布过渡期里旧构建写的详情缓存没有 officialLink 这个键
export interface PatchPurchaseSource {
  dlsiteCode?: string | null
  steamId?: number | null
  officialLink?: string | null
}

// 配置了推广 ID 就走 DLsite 的推广跳转 (dlaf), 没配置时退回普通商品页。楼层固定写 maniax:
// 商品不在这个楼层时 DLsite 自己会转到所在楼层 (「游戏信息」页签里的链接也是这样写的)。
// 编号与推广 ID 入库前都校验过字符集, 这里仍然转义: 它们被拼进路径, 不让手改库里的值改写路径结构
export const buildDlsitePurchaseUrl = (
  dlsiteCode: string,
  affiliateId: string
): string => {
  const code = encodeURIComponent(dlsiteCode)
  return affiliateId
    ? `https://www.dlsite.com/maniax/dlaf/=/t/s/link/work/aid/${encodeURIComponent(affiliateId)}/id/${code}.html`
    : `https://www.dlsite.com/maniax/work/=/product_id/${code}.html`
}

export const buildSteamStoreUrl = (steamId: number): string =>
  `https://store.steampowered.com/app/${steamId}`

// 菜单的顺序就是数组的顺序: 领取优惠券 > DLsite > Steam > 官方链接。优惠券是 DLsite 的, 只跟着
// DLsite 项出现 (条目没有 DLsite 编号或后台没填优惠券链接都不出)。三个字段都没有时返回空数组,
// 调用方据此不渲染「购买」按钮
export const buildPatchPurchaseLinks = (
  source: PatchPurchaseSource,
  config: AdminDlsiteConfig
): PatchPurchaseLink[] => {
  const links: PatchPurchaseLink[] = []

  const dlsiteCode = source.dlsiteCode?.trim()
  if (dlsiteCode) {
    const couponLink = config.couponLink.trim()
    if (couponLink) {
      links.push({ kind: 'coupon', href: couponLink })
    }
    links.push({
      kind: 'dlsite',
      href: buildDlsitePurchaseUrl(dlsiteCode, config.affiliateId.trim())
    })
  }

  if (source.steamId) {
    links.push({ kind: 'steam', href: buildSteamStoreUrl(source.steamId) })
  }

  const officialLink = source.officialLink?.trim()
  if (officialLink) {
    links.push({ kind: 'official', href: officialLink })
  }

  return links
}
