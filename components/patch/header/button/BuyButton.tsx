'use client'

import { useState } from 'react'
import { ShoppingCart } from 'lucide-react'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import { useKunExternalLinkPolicy } from '~/store/siteConfigStore'
import { resolveKunLinkNavigation } from '~/utils/kunLinkNavigation'
import type { KunButtonProps } from '~/components/ui/Button'
import type { PatchPurchaseLink } from '~/utils/patch/purchaseLink'
import type { BuyMenu, BuyMenuProps } from './BuyMenu'

// 菜单部分 (./BuyMenu, 连同下拉一族) 不静态导入: 作品页的首屏里原本没有下拉这一族, 静态导入实测让
// /[id] 的首屏 JS 多 24 KB gz (+17%)。首屏只画按钮, 指针移上来或聚焦时预取分块, 第一次按下时才挂载
// 菜单。取不到分块 (断网、发布切换) 不记住这次失败, 下一次悬停或按下重新取
let buyMenu: typeof BuyMenu | null = null
let buyMenuLoad: Promise<typeof BuyMenu> | null = null

const loadBuyMenu = () => {
  buyMenuLoad ??= import('./BuyMenu').then(
    (module) => (buyMenu = module.BuyMenu),
    (error: unknown) => {
      buyMenuLoad = null
      throw error
    }
  )
  return buyMenuLoad
}

const preloadBuyMenu = () => {
  void loadBuyMenu().catch(() => undefined)
}

interface LoadedMenu {
  Menu: typeof BuyMenu
  openOnMount: BuyMenuProps['openOnMount']
}

// 占位按钮与菜单的触发按钮是同一个外观。必须直接是 KunButton 元素, 不能再包一层组件: 浮层触发器按
// 子元素的类型认 KunButton (components/ui/overlay/OverlayTrigger.tsx)
const renderTrigger = (
  props?: Pick<
    KunButtonProps,
    | 'onPress'
    | 'onPointerEnter'
    | 'onFocus'
    | 'isPending'
    | 'aria-haspopup'
    | 'aria-expanded'
  >
) => (
  <KunButton
    variant="flat"
    color="primary"
    startContent={<ShoppingCart className="size-4" />}
    size="sm"
    title="购买正版"
    {...props}
  >
    购买
  </KunButton>
)

interface Props {
  // 服务端按 优惠券 > DLsite > Steam > 官方链接 排好的购买入口 (utils/patch/purchaseLink.ts), 这里不重排
  links: PatchPurchaseLink[]
}

// 页头「下载」右边的「购买」: 点开是一个菜单, 每一项是一条外链。去向与正文里的外链同一套规则
// (resolveKunLinkNavigation): 跳转页开着且域名没被排除就进站内的 /redirect, 域名被排除则本页直达,
// 跳转页关着则新标签打开。条目没有任何购买入口时不渲染
export const BuyButton = ({ links }: Props) => {
  const policy = useKunExternalLinkPolicy()
  const [isLoading, setIsLoading] = useState(false)
  const [loaded, setLoaded] = useState<LoadedMenu | null>(null)

  const items = links.flatMap((link) => {
    // 地址不可用 (协议不在白名单里) 的那一项不出, 不留一条点不动的菜单项
    const navigation = resolveKunLinkNavigation(link.href, policy)
    return navigation ? [{ kind: link.kind, ...navigation }] : []
  })

  if (!items.length) {
    return null
  }

  // 菜单挂上来之后顶替掉占位按钮, 往后的开合都是下拉自己的行为。第一次这一下由它在挂载时代为打开
  // (Dropdown 的 openOnMount): 键盘按下的照键盘按开 (聚焦第一项), 其余照鼠标按开 (聚焦菜单本身)
  if (loaded) {
    const { Menu, openOnMount } = loaded
    return (
      <Menu items={items} trigger={renderTrigger()} openOnMount={openOnMount} />
    )
  }

  const handlePress: KunButtonProps['onPress'] = (event) => {
    const openOnMount = event.pointerType === 'keyboard' ? 'first' : 'menu'
    // 分块已经到了 (悬停、聚焦时预取的) 就在这次按压里直接换上, 不闪一下在途指示
    if (buyMenu) {
      setLoaded({ Menu: buyMenu, openOnMount })
      return
    }
    setIsLoading(true)
    void loadBuyMenu().then(
      (Menu) => setLoaded({ Menu, openOnMount }),
      () => {
        setIsLoading(false)
        toast.error('购买菜单加载失败, 请稍后重试')
      }
    )
  }

  return renderTrigger({
    onPress: handlePress,
    onPointerEnter: preloadBuyMenu,
    onFocus: preloadBuyMenu,
    isPending: isLoading,
    // 菜单挂上来之前也报成收起的菜单按钮, 与挂上来之后 (useMenuTrigger 给的属性) 一致
    'aria-haspopup': true,
    'aria-expanded': false
  })
}
