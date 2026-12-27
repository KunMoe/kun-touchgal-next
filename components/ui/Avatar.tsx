'use client'

import type { FocusEventHandler, MouseEventHandler, ReactNode } from 'react'
import { mergeProps, useFocusRing, useIsSSR } from 'react-aria'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Avatar } from './v2/avatar.gen'
import { AvatarIcon } from './icons'

// v2 Avatar (use-avatar.ts / avatar.tsx) 换成普通元素 + 冻结的 v2 类名表。客户端模块: 焦点环与
// 「图片已加载」的状态都要 hook。
// <img> 恒在服务端渲染的 HTML 里 (v3 的 Avatar.Image 要等 JS 探测到加载成功才渲染, 首屏没有图)。
// 加载状态照 v2: 默认的 <img> 下 v2 跳过真实的加载探测 (shouldBypassImageLoad), 水合一结束就把
// data-loaded 置上, 图片随之淡入 (不透明度 0 → 1, 500ms); 加载失败从来探测不到, 也就没有回退。
// 这里用 useIsSSR 得到同一个时刻: 服务端与水合那一遍为真, 之后为假; 客户端直接挂载时一开始就为假。
// 只收调用点用到的属性 (含 KunAvatar 经 avatarProps 转进来的), 其余 v2 属性写了编译不过
export interface AvatarProps {
  as?: 'button'
  src?: string
  name?: string
  alt?: string
  size?: 'sm' | 'md' | 'lg'
  color?: 'primary' | 'secondary'
  // none 只有 User 的头像用 (资源页的站点 logo)
  radius?: 'full' | 'none'
  isBordered?: boolean
  showFallback?: boolean
  className?: string
  // 只用来退出 Tab 序列: 盖掉 Tooltip 给触发器补的 0
  tabIndex?: -1
  onClick?: MouseEventHandler<HTMLElement>
  onMouseEnter?: MouseEventHandler<HTMLElement>
  onFocus?: FocusEventHandler<HTMLElement>
}

// v2 的 getInitials 默认值 (@heroui/shared-utils 的 safeText): 不超过 4 个字符原样, 否则取前 3 个
const safeText = (text: string) => (text.length <= 4 ? text : text.slice(0, 3))

export const Avatar = ({
  as,
  src,
  name,
  alt = name || 'avatar',
  size,
  color,
  radius,
  isBordered,
  showFallback: showFallbackProp = false,
  className,
  ...rest
}: AvatarProps) => {
  const Component = as ?? 'span'
  const isSSR = useIsSSR()
  const isImgLoaded = !isSSR && !!src
  // 照 v2: 只有 as="button" 的头像可聚焦 (调用点不写 isFocusable)
  const canBeFocused = as === 'button'
  const { isFocused, isFocusVisible, focusProps } = useFocusRing()
  const slots = v2Slots(v2Avatar, { size, color, radius, isBordered })
  const showFallback = (!src || !isImgLoaded) && showFallbackProp

  let fallback: ReactNode = null
  if (showFallback || !src) {
    fallback = name ? (
      <span aria-label={alt} className={slots.name} role="img">
        {safeText(name)}
      </span>
    ) : (
      <span aria-label={alt} className={slots.icon} role="img">
        <AvatarIcon />
      </span>
    )
  }

  // 其余属性 (KunAvatar 的事件与 tabIndex、Tooltip / v2 DropdownTrigger 克隆上来的 ref 与触发器属性) 落在根元素上
  return (
    <Component
      tabIndex={canBeFocused ? 0 : -1}
      data-focus={(canBeFocused && isFocused) || undefined}
      data-focus-visible={(canBeFocused && isFocusVisible) || undefined}
      className={cn(slots.base, className)}
      {...mergeProps(rest, canBeFocused ? focusProps : {})}
    >
      {src ? (
        <img
          src={src}
          data-loaded={isImgLoaded || undefined}
          className={slots.img}
          alt={alt}
        />
      ) : null}
      {fallback}
    </Component>
  )
}
