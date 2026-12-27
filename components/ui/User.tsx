import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2User } from './v2/user.gen'
import { Avatar } from './Avatar'
import type {
  FocusEventHandler,
  MouseEventHandler,
  ReactNode,
  Ref
} from 'react'
import type { AvatarProps } from './Avatar'

// v2 User (use-user.ts / user.tsx) 换成普通元素 + 冻结的 v2 类名表, 头像用同目录的 Avatar。不带
// 'use client': v2 只在可聚焦时 (isFocusable 或 as="button", 调用点都没有) 才接焦点环, 不可聚焦时
// data-focus / data-focus-visible 永不出现, 这里没有要 hook 的东西, 服务端组件可以直接渲染 (头像是
// 客户端模块, 经它自己的边界)。
// 只收调用点用到的属性。头像的属性里 classNames 只有 base (v2 Avatar 把它与 className 一起并进根元素
// 的类名, 这里照样并好再交给 Avatar), 不收 as 与事件; v2 给头像补的 isFocusable: false 是 Avatar 的
// 默认, 不用写。v2 不替头像补 name, 这里也不补
export interface UserAvatarProps extends Omit<
  AvatarProps,
  'as' | 'tabIndex' | 'onClick' | 'onMouseEnter' | 'onFocus'
> {
  classNames?: { base?: string }
}

export interface UserProps {
  name: ReactNode
  description?: ReactNode
  className?: string
  avatarProps?: UserAvatarProps
  // 只用来退出 Tab 序列: 盖掉 Tooltip 给触发器补的 0
  tabIndex?: -1
  onClick?: MouseEventHandler<HTMLDivElement>
  onMouseEnter?: MouseEventHandler<HTMLDivElement>
  onFocus?: FocusEventHandler<HTMLDivElement>
  ref?: Ref<HTMLDivElement>
}

const SLOTS = v2Slots(v2User, {})

export const User = ({
  name,
  description,
  className,
  avatarProps,
  ...rest
}: UserProps) => {
  const {
    classNames,
    className: avatarClassName,
    ...avatar
  } = avatarProps ?? {}

  // tabIndex 照 v2 写在其余属性之前, 让 Tooltip 克隆触发器时塞进来的 tabIndex 盖掉它 (Tooltip 照 v2
  // 给触发器补 tabIndex 0, 见 Tooltip.tsx)。直接当触发器的只有卡片链接里的 KunUser, 它自己写了 -1、
  // 不进 Tab 序列; 独立的 KunUser 外面是一个链接, 停靠点是那个链接。所以现有调用点都是 -1。
  // 其余属性 (KunUser 的事件、Tooltip 克隆上来的 ref、指针 / 焦点 / 键盘事件与 aria-describedby)
  // 落在根元素上
  return (
    <div tabIndex={-1} className={cn(SLOTS.base, className)} {...rest}>
      <Avatar {...avatar} className={cn(classNames?.base, avatarClassName)} />
      <div className={SLOTS.wrapper}>
        <span className={SLOTS.name}>{name}</span>
        <span className={SLOTS.description}>{description}</span>
      </div>
    </div>
  )
}
