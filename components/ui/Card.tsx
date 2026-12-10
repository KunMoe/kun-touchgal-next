import NextLink from 'next/link'
import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Card, v2CardPseudo } from './v2/card.gen'
import { KunCardButton } from './CardButton'

// v2 Card 族 (use-card.ts / card.tsx) 换成普通元素 + 冻结的 v2 类名表。不带 'use client':
// Card / CardHeader / CardBody / CardFooter / KunCardLink 都没有状态, 服务端组件可以直接渲染。
// 只有「可按压的按钮卡片」(isPressable + onPress) 要按压与焦点环的 hook, 放在客户端模块 CardButton。
// 没有调用点写的 v2 属性 (radius、isHoverable、isBlurred、classNames 等) 一律不收, 写了编译不过。

interface CardBaseProps {
  id?: string
  shadow?: 'none'
  className?: string
  children?: ReactNode
}

// isPressable 与 onPress 成对出现: 按钮卡片必须有按下去做什么; 链接卡片用 KunCardLink
type CardProps = CardBaseProps &
  (
    | { isPressable?: false; onPress?: undefined }
    | { isPressable: true; onPress: () => void }
  )

export const Card = ({
  isPressable,
  onPress,
  shadow,
  className,
  ...rest
}: CardProps) => {
  if (isPressable) {
    return (
      <KunCardButton
        {...rest}
        shadow={shadow}
        onPress={onPress}
        className={className}
      />
    )
  }
  // 照 v2: 不可按压的卡片也是 tabIndex -1 (点卡片内部会让卡片本身拿到焦点)。
  // 其余属性 (调用点的 id、v2 浮层克隆上来的属性) 落在根元素上, 与 v2 一样
  return (
    <div
      tabIndex={-1}
      {...rest}
      className={cn(v2Slots(v2Card, { shadow }).base, className)}
    />
  )
}

// v2 经 context 把卡片的槽位类传给 header / body / footer; 这三个槽位只随 radius 变,
// 调用点都不写 radius, 所以是常量: 不需要 context, 也就不需要 'use client'
const SECTIONS = v2Slots(v2Card, {})

type CardSectionProps = Pick<
  HTMLAttributes<HTMLDivElement>,
  'className' | 'role' | 'aria-labelledby' | 'children'
>

export const CardHeader = ({ className, ...rest }: CardSectionProps) => (
  <div {...rest} className={cn(SECTIONS.header, className)} />
)

export const CardBody = ({ className, ...rest }: CardSectionProps) => (
  <div {...rest} className={cn(SECTIONS.body, className)} />
)

export const CardFooter = ({ className, ...rest }: CardSectionProps) => (
  <div {...rest} className={cn(SECTIONS.footer, className)} />
)

// 整张卡片是一个 next/link 的 <a> 时用这个, 调用点不再写 isPressable 加 as 指向 Link。外观与 v2
// 那种写法的卡片相同: pseudo 口味的表把按下与键盘焦点的状态写成 :active /
// :focus-visible, 链接不需要 JS。与 v2 不同的是它就是一个链接: 不再带 role="button" 与 tabIndex 0
// (同 KunLinkButton, 理由在任务文件 5.1 第 2 条), 也没有水波纹 (所有者裁定去掉)。
// props 是可序列化值的白名单: 服务端模块里也能用, 函数 prop 过不了 RSC 边界。
// 这个文件在服务端图里, __tests__/server-graph-heroui.test.ts 逐字扫源码, 注释里也不写 as 的花括号形式
interface KunCardLinkProps {
  href: string
  prefetch?: boolean
  target?: string
  rel?: string
  className?: string
  children?: ReactNode
}

const CARD_LINK_BASE = v2Slots(v2CardPseudo, { isPressable: true }).base

export const KunCardLink = ({ className, ...link }: KunCardLinkProps) => (
  <NextLink {...link} className={cn(CARD_LINK_BASE, className)} />
)
