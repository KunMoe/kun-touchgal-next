import { cloneElement, isValidElement } from 'react'
import { cn } from '~/utils/cn'
import { v2ButtonPseudo, v2ButtonRac } from './v2/button.gen'
import { v2Class } from './v2/engine'
import type { ReactElement, ReactNode } from 'react'

// 按钮外观的唯一出处: KunButton (react-aria-components 的 Button)、KunLinkButton (next/link)
// 与「长得像按钮的 span」三处共用。不带 'use client': KunLinkButton 要在服务端组件里算类名,
// 而 components/ui/Button.tsx 是客户端模块, 服务端拿到的只是引用、调不了里面的函数。
// 取值只收调用点用到的 (variant 没有 faded, radius 只有 lg / full)
export type KunButtonColor =
  'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'danger'
export type KunButtonVariant =
  'solid' | 'bordered' | 'light' | 'flat' | 'shadow' | 'ghost'
export type KunButtonSize = 'sm' | 'md' | 'lg'
export type KunButtonRadius = 'lg' | 'full'

export interface KunButtonLook {
  color?: KunButtonColor
  variant?: KunButtonVariant
  size?: KunButtonSize
  radius?: KunButtonRadius
  isIconOnly?: boolean
  fullWidth?: boolean
  isDisabled?: boolean
  className?: string
}

// 图标按钮里只有一个对读屏隐藏的图标, 写了 isIconOnly 就必须写 aria-label, 漏了编译不过。外面包着
// Tooltip 也要写 (它只在打开时给按钮挂描述, 不给名字); 名字写在按钮上, 不写在里面的图标上
export type KunIconOnlyName =
  { isIconOnly?: false } | { isIconOnly: true; 'aria-label': string }

// 与 HeroUI 2.8.1 的 use-button 交给主题函数的取值一致 (缺省值相同; 不在按钮组里, 站点没有关动画):
// 布尔轴传 false 而不是不传, 结果才与 v2 逐字相同
const variantsOf = ({
  color = 'default',
  variant = 'solid',
  size = 'md',
  radius,
  isIconOnly = false,
  fullWidth = false,
  isDisabled = false
}: KunButtonLook) => ({
  size,
  color,
  variant,
  radius,
  fullWidth,
  isDisabled,
  isInGroup: false,
  disableAnimation: false,
  isIconOnly
})

// v2 把调用点的 className 交给主题函数一起合并; 这里先取表、有 className 时再合并一次, 结果相同
const withClassName = (classes: string, className?: string) =>
  className ? cn(classes, className) : classes

// 没有交互状态属性的普通元素 (链接、span) 用: 悬停 / 按下 / 键盘焦点写成 hover: / active: /
// focus-visible:, 不靠脚本
export const kunButtonClass = ({ className, ...look }: KunButtonLook) =>
  withClassName(v2Class(v2ButtonPseudo, variantsOf(look)), className)

// react-aria-components 的 Button 用: 状态取自它写的 data-hovered / data-pressed / data-focus-visible
export const kunButtonRacClass = ({ className, ...look }: KunButtonLook) =>
  withClassName(v2Class(v2ButtonRac, variantsOf(look)), className)

// 与 v2 use-button 的 getIconClone 相同: 前后图标对读屏隐藏, 不是元素的 (空串) 不画
export const kunButtonIcon = (icon: ReactNode) =>
  isValidElement(icon)
    ? cloneElement(icon as ReactElement<Record<string, unknown>>, {
        'aria-hidden': true,
        focusable: false
      })
    : null
