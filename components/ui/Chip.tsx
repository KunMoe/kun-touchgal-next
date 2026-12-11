import { isValidElement } from 'react'
import type { MouseEventHandler, ReactNode } from 'react'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Chip } from './v2/chip.gen'
import { KunChipClose } from './ChipClose'

// v2 Chip (use-chip.ts / chip.tsx) 换成普通元素 + 冻结的 v2 类名表。不带 'use client': 服务端组件
// 可以直接渲染。其余属性 (onClick、ref、aria-*, 以及 Tooltip 克隆到触发器上的那些) 原样落在根元素上,
// 与 v2 一样。只有关闭钮要按压与焦点环的 hook, 放在客户端模块 ChipClose。
// 只收调用点用到的属性: dot / bordered / faded 变体、radius、avatar、endContent、除 content 以外的
// classNames 槽位都没有调用点, 写了编译不过。
//
// v2 还给 startContent 克隆上 max-h-{80%}: 这个类只写在 HeroUI 的源码里 (当时在 node_modules,
// Tailwind 不扫那里), 站点构建出的 CSS 里没有它的规则, 一直不起作用, 所以不照搬 (写成字面量反而会生成规则、改变外观)
type ChipColor =
  'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'danger'

interface ChipProps {
  // 照 v2: as="button" 不补 type
  as?: 'button'
  variant?: 'solid' | 'flat' | 'light' | 'shadow'
  color?: ChipColor
  size?: 'sm' | 'md' | 'lg'
  isDisabled?: boolean
  startContent?: ReactNode
  onClose?: () => void
  onClick?: MouseEventHandler<HTMLElement>
  className?: string
  classNames?: { content?: string }
  children?: ReactNode
}

export const Chip = ({
  as,
  variant,
  color,
  size,
  isDisabled,
  startContent,
  onClose,
  className,
  classNames,
  children,
  ...rest
}: ChipProps) => {
  const Component = as ?? 'div'
  const isCloseable = !!onClose
  const variants = {
    variant,
    color,
    size,
    isDisabled,
    isCloseable,
    hasStartContent: !!startContent,
    hasEndContent: isCloseable,
    isOneChar: typeof children === 'string' && children.length === 1
  }
  const slots = v2Slots(v2Chip, variants)
  return (
    <Component {...rest} className={cn(slots.base, className)}>
      {/* v2 只渲染元素形态的 startContent, 字符串等一律丢掉 */}
      {isValidElement(startContent) ? startContent : null}
      <span className={cn(slots.content, classNames?.content)}>{children}</span>
      {onClose ? (
        <KunChipClose
          variants={variants}
          onClose={onClose}
          isDisabled={isDisabled}
        />
      ) : null}
    </Component>
  )
}
