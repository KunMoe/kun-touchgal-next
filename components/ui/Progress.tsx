'use client'

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { mergeProps, useProgressBar } from 'react-aria'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Progress } from './v2/progress.gen'

// v2 Progress (use-progress.ts / progress.tsx): 读屏一侧用 react-aria 的 useProgressBar, DOM 与类名照 v2
// (base > labelWrapper? > track > indicator, 指示条靠 translateX 移动)。客户端模块: v2 挂载后先让指示条
// 停在 -100% 等 100ms 再动 (配合表里 500ms 的 transition-transform 做出「长出来」的动画), 要 effect。
// 数值文案 (showValueLabel) 是 aria-valuetext, 由 react-aria 按百分比格式化
// 只收调用点用到的属性, 其余 v2 属性写了编译不过
interface ProgressProps {
  value?: number
  maxValue?: number
  label?: ReactNode
  showValueLabel?: boolean
  size?: 'sm' | 'md'
  color?: 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'danger'
  radius?: 'sm'
  className?: string
  classNames?: Partial<Record<'base' | 'indicator', string>>
  'aria-label'?: string
}

const MOUNT_DELAY_MS = 100
const PERCENT: Intl.NumberFormatOptions = { style: 'percent' }

export const Progress = ({
  value = 0,
  maxValue = 100,
  label,
  showValueLabel = false,
  size,
  color,
  radius,
  className,
  classNames,
  'aria-label': ariaLabel,
  ...rest
}: ProgressProps) => {
  const [isMounted, setIsMounted] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setIsMounted(true), MOUNT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])
  const { progressBarProps, labelProps } = useProgressBar({
    label,
    value,
    maxValue,
    formatOptions: PERCENT,
    'aria-label': ariaLabel
  })
  const slots = v2Slots(v2Progress, { size, color, radius })
  // 百分比钳在 0–100 (v2 的 clampPercentage), 挂载满 100ms 之前不给值
  const percentage = isMounted
    ? Math.min(100, Math.max(0, (value / maxValue) * 100))
    : undefined
  return (
    <div
      className={cn(slots.base, classNames?.base, className)}
      {...mergeProps(progressBarProps, rest)}
    >
      {label || showValueLabel ? (
        <div className={slots.labelWrapper}>
          {label ? (
            <span className={slots.label} {...labelProps}>
              {label}
            </span>
          ) : null}
          {showValueLabel ? (
            <span className={slots.value}>
              {progressBarProps['aria-valuetext']}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className={slots.track}>
        <div
          className={cn(slots.indicator, classNames?.indicator)}
          style={{ transform: `translateX(-${100 - (percentage || 0)}%)` }}
        />
      </div>
    </div>
  )
}
