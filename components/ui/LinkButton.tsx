import NextLink from 'next/link'
import { kunButtonClass, kunButtonIcon } from './buttonClass'
import type { ReactNode } from 'react'
import type { KunButtonLook, KunIconOnlyName } from './buttonClass'

// 链接式按钮 (渲染成 next/link 的 <a>) 一律用这个, 服务端与客户端模块都一样: 调用点不手写链接的
// 按钮类名, 换实现时只改这里。没有 hook、不带 'use client': 悬停 / 按下 / 键盘焦点由 pseudo 口味的
// 类名表写成 hover: / active: / focus-visible:, 服务端组件直接渲染。
// props 是调用点用到的白名单 (换实现时要接住的只有这些; v2 的 radius / fullWidth / isDisabled
// 没有调用点, 不收)。包在 Tooltip 里时, Tooltip 克隆进来的触发器属性 (事件与 ref) 不在类型里, 经剩余属性交给 next/link。
// 默认不预取 (同 components/ui/Link): 站内除了 /doc 都是动态页, 预取要回源执行目标页的 generateMetadata,
// 点击却没有变快。指向 /doc 的写 prefetch="auto"
interface KunLinkButtonBaseProps extends Pick<
  KunButtonLook,
  'color' | 'variant' | 'size' | 'isIconOnly' | 'className'
> {
  href: string
  target?: string
  rel?: string
  prefetch?: boolean | 'auto'
  'aria-label'?: string
  startContent?: ReactNode
  endContent?: ReactNode
  children?: ReactNode
}

type KunLinkButtonProps = KunLinkButtonBaseProps & KunIconOnlyName

export const KunLinkButton = ({
  color,
  variant,
  size,
  isIconOnly,
  className,
  startContent,
  endContent,
  children,
  prefetch = false,
  ...link
}: KunLinkButtonProps) => (
  <NextLink
    {...link}
    prefetch={prefetch}
    className={kunButtonClass({ color, variant, size, isIconOnly, className })}
  >
    {kunButtonIcon(startContent)}
    {children}
    {kunButtonIcon(endContent)}
  </NextLink>
)
