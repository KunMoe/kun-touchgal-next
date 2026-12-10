import type { ReactNode } from 'react'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Skeleton } from './v2/skeleton.gen'

// v2 Skeleton (use-skeleton.ts) 换成普通元素 + 冻结的 v2 类名表: base (闪光画在 ::before 上, 关键帧在
// 冻结的主题层里) 包着 content (isLoaded 之前不可见)。不带 'use client', 服务端组件可以直接渲染。
// 调用点只当占位块用, 不写 isLoaded / classNames, 不收
const SLOTS = v2Slots(v2Skeleton, {})

export const Skeleton = ({
  className,
  children,
  ...rest
}: {
  className?: string
  children?: ReactNode
}) => (
  <div {...rest} className={cn(SLOTS.base, className)}>
    <div className={SLOTS.content}>{children}</div>
  </div>
)
