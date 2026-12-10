import type { ReactNode } from 'react'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Navbar } from './v2/navbar.gen'

// v2 Navbar 族 (@heroui/navbar 2.2.21) 换成普通元素 + 冻结的 v2 类名表。这个模块不带 'use client':
// Brand / Content / Item / MenuItem 是纯元素, 它们的槽位类不随任何变体变 (表里只有 base / wrapper /
// menu 随 maxWidth、isBlurred 变), 不需要像 v2 那样经 context 取类名, 服务端组件可以直接渲染。
// 共用「菜单开没开」这一份状态的 Navbar / NavbarMenu / NavbarMenuToggle 在客户端模块 NavbarClient.tsx。
// 子项不再按元素类型挑出来: v2 用 pickChildren 只把「直接子元素里的 NavbarMenu」挪到 header 外面,
// 而菜单无论放在哪儿都 portal 到 body, 渲染出的 DOM 一样。
// 没有调用点写的 v2 属性一律不收, 写了编译不过。
export { Navbar, NavbarMenu, NavbarMenuToggle } from './NavbarClient'

const SLOTS = v2Slots(v2Navbar, {})

interface NavbarBrandProps {
  className?: string
  children?: ReactNode
}

export const NavbarBrand = ({ className, children }: NavbarBrandProps) => (
  <div className={cn(SLOTS.brand, className)}>{children}</div>
)

interface NavbarContentProps {
  // 缺省是 ul; User.tsx 那一组里放的不全是 li, 写 as="div"
  as?: 'ul' | 'div'
  justify?: 'start' | 'end'
  className?: string
  children?: ReactNode
}

export const NavbarContent = ({
  as: Element = 'ul',
  justify = 'start',
  className,
  children
}: NavbarContentProps) => (
  <Element className={cn(SLOTS.content, className)} data-justify={justify}>
    {children}
  </Element>
)

interface NavbarItemProps {
  isActive?: boolean
  className?: string
  children?: ReactNode
}

export const NavbarItem = ({
  isActive,
  className,
  children
}: NavbarItemProps) => (
  <li className={cn(SLOTS.item, className)} data-active={isActive || undefined}>
    {children}
  </li>
)

// v2 还从 context 读菜单状态写一个 data-open: 表里与调用点都没有读它的类, 不写, 这一项也就不需要 context
export const NavbarMenuItem = ({ children }: { children?: ReactNode }) => (
  <li className={SLOTS.menuItem}>{children}</li>
)
