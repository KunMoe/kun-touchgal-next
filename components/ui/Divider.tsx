import { cn } from '~/utils/cn'
import { v2Class } from './v2/engine'
import { v2Divider } from './v2/divider.gen'

// v2 Divider (use-divider.ts + use-separator.ts) 换成普通元素 + 冻结的 v2 类名表。不带 'use client':
// 服务端组件可以直接渲染。调用点只有横向的 <hr> (role="separator", 不写 orientation 时 v2 也不出
// data-orientation), 竖向没有调用点, 不收
const BASE = v2Class(v2Divider, {})

export const Divider = ({ className, ...rest }: { className?: string }) => (
  <hr role="separator" {...rest} className={cn(BASE, className)} />
)
