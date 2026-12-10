'use client'

import { useEffect, useRef } from 'react'
import { cn } from '~/utils/cn'
import { v2Class } from './v2/engine'
import { v2ScrollShadow } from './v2/scroll-shadow.gen'
import type { CSSProperties, ReactNode } from 'react'

// v2 ScrollShadow (use-scroll-shadow.ts + @heroui/use-data-scroll-overflow) 换成普通元素 + 冻结的
// v2 类名表。客户端模块: 遮罩的取舍要读滚动位置。只收调用点用到的 className 与 children; 方向、尺寸、
// offset、visibility、hideScrollBar 等一律不收 (调用点只有默认的竖向、40px、visibility="auto")。
const BASE = v2Class(v2ScrollShadow, {})

// 照 v2 的遮罩尺寸默认值 (size = 40)
const STYLE = { '--scroll-shadow-size': '40px' } as CSSProperties

// 照 v2 的 useDataScrollOverflow (竖向、visibility="auto"、offset 0) 由滚动位置得出的属性: 上下两侧
// 都有没露出来的内容时只写 data-top-bottom-scroll, 否则两侧各写 "true" / "false"; null 是删掉
export const scrollOverflowAttrs = (
  scrollTop: number,
  clientHeight: number,
  scrollHeight: number
): Record<string, string | null> => {
  const hasBefore = scrollTop > 0
  const hasAfter = scrollTop + clientHeight < scrollHeight
  return hasBefore && hasAfter
    ? {
        'data-top-bottom-scroll': 'true',
        'data-top-scroll': null,
        'data-bottom-scroll': null
      }
    : {
        'data-top-scroll': String(hasBefore),
        'data-bottom-scroll': String(hasAfter),
        'data-top-bottom-scroll': null
      }
}

export const ScrollShadow = ({
  className,
  children
}: {
  className?: string
  children?: ReactNode
}) => {
  const ref = useRef<HTMLDivElement>(null)

  // 类名表按 scrollOverflowAttrs 写的三个属性换遮罩。属性直接写在元素上、不走 React 状态: 滚动不
  // 触发重渲染, 与 v2 相同。
  // 重新检查的时机也照 v2: 挂载、每次滚动 (捕获阶段, 里面可滚动的子元素也算), 以及 children 变了
  // 的每次渲染 (v2 的 updateDeps: [children]); 只改尺寸、不重渲染也不滚动时不重新检查 (v2 同样)。
  // v2 为虚拟滚动的 HeroUI Listbox 读 ul[data-slot="list"] 上的 data-virtual-scroll-*, 这里的子元素
  // 里没有它, 不照搬
  useEffect(() => {
    const el = ref.current
    if (!el) {
      return
    }
    const check = () => {
      const attrs = scrollOverflowAttrs(
        el.scrollTop,
        el.clientHeight,
        el.scrollHeight
      )
      for (const [name, value] of Object.entries(attrs)) {
        if (value === null) {
          el.removeAttribute(name)
        } else {
          el.setAttribute(name, value)
        }
      }
    }
    check()
    el.addEventListener('scroll', check, true)
    return () => el.removeEventListener('scroll', check, true)
  }, [children])

  // 属性的先后照 v2 (服务端标记逐字可比): class、data-orientation、style
  return (
    <div
      ref={ref}
      className={cn(BASE, className)}
      data-orientation="vertical"
      style={STYLE}
    >
      {children}
    </div>
  )
}
