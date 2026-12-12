'use client'

import { Gamepad2, Globe, Store, TicketPercent } from 'lucide-react'
import {
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger
} from '~/components/ui/Dropdown'
import type { ComponentProps } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { KunDropdownProps } from '~/components/ui/Dropdown'
import type { KunLinkNavigation } from '~/utils/kunLinkNavigation'
import type { PatchPurchaseLinkKind } from '~/utils/patch/purchaseLink'

// 「购买」的菜单部分, 只经 BuyButton.tsx 的 import() 加载 (下拉一族不进作品页的首屏, 见那边的注释)

const PURCHASE_ITEMS: Record<
  PatchPurchaseLinkKind,
  { label: string; Icon: LucideIcon }
> = {
  coupon: { label: '领取优惠券', Icon: TicketPercent },
  dlsite: { label: 'DLsite', Icon: Store },
  steam: { label: 'Steam', Icon: Gamepad2 },
  official: { label: '官方链接', Icon: Globe }
}

export interface BuyMenuItem extends KunLinkNavigation {
  kind: PatchPurchaseLinkKind
}

export interface BuyMenuProps {
  // 已按外链策略判过去向的购买入口, 顺序即菜单的顺序
  items: BuyMenuItem[]
  // BuyButton 画的那个按钮 (与它挂载菜单之前的占位按钮同一个外观)
  trigger: ComponentProps<typeof DropdownTrigger>['children']
  openOnMount: NonNullable<KunDropdownProps['openOnMount']>
}

// 每一项是一条带 href 的菜单项, 这里不接点击: 同源的 /redirect 由菜单走客户端跳转, 带 _blank 的与
// 外站地址由浏览器按 <a> 的默认行为打开 (components/ui/Dropdown.tsx 的 href / target / rel)
export const BuyMenu = ({ items, trigger, openOnMount }: BuyMenuProps) => (
  // 菜单 (下限 200px) 比按钮宽, 左缘对齐按钮左缘向右展开; 右侧放不下时由定位层整体左移留在视口内
  <Dropdown openOnMount={openOnMount} placement="bottom-start">
    <DropdownTrigger>{trigger}</DropdownTrigger>
    <DropdownMenu aria-label="购买渠道">
      {items.map(({ kind, href, openInNewTab }) => {
        const { label, Icon } = PURCHASE_ITEMS[kind]
        return (
          <DropdownItem
            key={kind}
            textValue={label}
            href={href}
            target={openInNewTab ? '_blank' : undefined}
            rel={openInNewTab ? 'noopener noreferrer' : undefined}
            startContent={<Icon className="size-4" />}
          >
            {label}
          </DropdownItem>
        )
      })}
    </DropdownMenu>
  </Dropdown>
)
