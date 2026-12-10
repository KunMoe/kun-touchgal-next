import NextLink from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { kunSiteOrigin } from '~/config/env.public'
import { cn } from '~/utils/cn'
import { v2Class } from './v2/engine'
import { v2LinkPseudo } from './v2/link.gen'
import { LinkIcon } from './icons'

// v2 Link (use-link.ts) 换成原生链接 + 冻结的 v2 类名表的 pseudo 口味 (v2 的 data-[focus-visible]
// 换成 :focus-visible, hover / active 在 v2 里本来就是伪类)。没有 JS, 不带 'use client', 服务端组件
// 可以直接渲染。站内地址经 next/link: v2 靠 HeroUIProvider 的 navigate={router.push} 做客户端跳转、
// 不预取, 所以 prefetch 默认 false。
// 与 v2 的出入: v2 的 <a> 上多一个 role="link" tabIndex 0 (它把 elementType 算成了字符串
// "undefined"), 这里是原生链接的语义 (不可见)。
// isDisabled: v2 仍可 Tab 到、按下由 JS 拦住。这里没有 JS, 留着 href 就拦不住 (tabIndex -1 挡不住读屏的
// 虚拟点击, pointer-events-none 也挡不住程序化的 click), 所以渲染成不带 href 的原生 <a>: 既不可聚焦也
// 不可激活, 补 role="link" 与 aria-disabled 让读屏仍读成「已禁用的链接」; onPress 也不再接上。
// 不可聚焦是裁定接受的差异。类名不变 (preflight 已让 <a> 继承颜色与下划线, 去掉 href 不丢 UA 样式)。
// 其余属性 (aria-*、title、style, 以及 v2 Button 的 as 指向 Link 时传下来的那一整套) 原样落在 <a> 上
export interface LinkProps {
  // 外链组件在不可跳转时不给地址 (KunExternalLink), 渲染成不带 href 的 <a>
  href?: string
  color?: 'foreground' | 'primary'
  size?: 'sm'
  underline?: 'always' | 'hover'
  isExternal?: boolean
  isDisabled?: boolean
  showAnchorIcon?: boolean
  prefetch?: boolean
  target?: string
  rel?: string
  title?: string
  style?: CSSProperties
  className?: string
  'aria-label'?: string
  'aria-current'?: 'page'
  // v2 的按压回调, 唯一的调用点 (资源下载计数) 只关心「点了」: 原生链接上就是 click
  // (回车在链接上也派发 click)
  onPress?: () => void
  children?: ReactNode
}

// 站内地址: 按本站的部署源解析之后同源, 与 v2 (shouldClientNavigate) 的判据相同: 相对地址、?query、
// #hash 与写全的本站地址都算。部署源是构建期内联的值, 服务端与客户端选的是同一种元素; next/link 点击时
// 还会拿 location 再核一次源, 从别的主机访问的照常整页跳转。解析不了的算站外。不按前缀判: "/\host"
// 以 "/" 开头、又不是 "//", 浏览器却把它解析到别的源
const isInternal = (href: string | undefined): href is string => {
  if (!href) {
    return false
  }
  try {
    const site = new URL(kunSiteOrigin()).origin
    return new URL(href, site).origin === site
  } catch {
    return false
  }
}

export const Link = ({
  href,
  color,
  size,
  underline,
  isExternal,
  isDisabled,
  showAnchorIcon,
  prefetch = false,
  onPress,
  className,
  children,
  ...rest
}: LinkProps) => {
  const props = {
    ...rest,
    ...(isExternal
      ? {
          target: rest.target ?? '_blank',
          rel: rest.rel ?? 'noopener noreferrer'
        }
      : null),
    ...(isDisabled
      ? { role: 'link', 'aria-disabled': true, 'data-disabled': true }
      : null),
    ...(onPress && !isDisabled ? { onClick: onPress } : null),
    className: cn(
      v2Class(v2LinkPseudo, { color, size, underline, isDisabled }),
      className
    )
  }
  const content = (
    <>
      {children}
      {showAnchorIcon ? <LinkIcon /> : null}
    </>
  )
  if (isDisabled) {
    return <a {...props}>{content}</a>
  }
  return isInternal(href) && !isExternal ? (
    <NextLink {...props} href={href} prefetch={prefetch}>
      {content}
    </NextLink>
  ) : (
    <a {...props} href={href}>
      {content}
    </a>
  )
}
