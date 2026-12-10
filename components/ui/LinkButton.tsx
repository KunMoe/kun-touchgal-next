'use client'

import { Button } from '@heroui/react'
import Link from 'next/link'
import type { ButtonProps } from '@heroui/react'

// 链接式按钮 (渲染成 next/link 的 <a>) 一律用这个, 服务端与客户端模块都一样: 调用点不写 as={Link},
// 换 HeroUI 的实现时只改这里。Server Component 中不能写 as={Link} (函数 prop 无法跨 RSC 边界序列化),
// props 用白名单以避免函数 prop 再次穿越边界, 要加只加调用点确实用到的可序列化值。
// __tests__/server-graph-heroui.test.ts 对服务端图全图执法: 服务端模块里不出现 as={标识符}
interface Props extends Pick<
  ButtonProps,
  | 'variant'
  | 'color'
  | 'size'
  | 'radius'
  | 'fullWidth'
  | 'isDisabled'
  | 'isIconOnly'
  | 'startContent'
  | 'endContent'
  | 'className'
  | 'children'
  | 'target'
  | 'rel'
  | 'aria-label'
> {
  href: string
}

export const KunLinkButton = ({ href, ...props }: Props) => {
  return <Button {...props} as={Link} href={href} />
}
