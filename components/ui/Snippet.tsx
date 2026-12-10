'use client'

import { cloneElement, useEffect, useRef, useState } from 'react'
import { cn } from '~/utils/cn'
import { KunButton } from './Button'
import { Tooltip } from './Tooltip'
import { CheckLinearIcon, CopyLinearIcon } from './icons'
import { v2Slots } from './v2/engine'
import { v2SnippetRac } from './v2/snippet.gen'
import type { ReactElement } from 'react'

// v2 Snippet (use-snippet.ts / snippet.tsx + @heroui/use-clipboard) 换成普通元素 + 冻结的 v2 类名表。
// 客户端模块: 「已复制」的状态要 hook。复制钮是 KunButton (react-aria-components, 所以取 rac 口味的
// 表: 复制钮悬停不变底色那条写的是 data-hovered), 外面的提示仍是 v2 的 Tooltip (浮层族这一批不换,
// 它克隆触发器属性到 KunButton 上的做法在 P1 验证过)。
// 只收调用点用到的属性: 内容是一段字符串; symbol 只有 "" (调用点都不要提示符, v2 默认的 "$" 不实现,
// 不写编译不过); variant 只有默认的 flat; color 只有 primary / danger 与不写时的 default; size 只有
// lg 与不写时的 md; copyIcon 是一个收 className 的元素 (照 v2 克隆进复制钮的类名)。checkIcon、
// codeString、hideCopyButton、hideSymbol、disableTooltip、timeout、tooltipProps、classNames 等不收
export interface SnippetProps {
  children: string
  symbol: ''
  variant?: 'flat'
  color?: 'primary' | 'danger'
  size?: 'lg'
  copyIcon?: ReactElement<{ className?: string }>
  disableCopy?: boolean
  className?: string
}

// 复制钮的读屏名与提示文案是适配层自己写的名字, 用中文 (同 Spinner 的「加载中」、Chip 关闭钮的「移除」);
// v2 的 "Copy to clipboard" 是库的英文默认值, 不是站点的选择
const COPY_LABEL = '复制到剪贴板'

// 照 v2 的 useClipboard: 写进剪贴板成功之后 copied 为真, 2 秒后回落; 再次复制重新计时。不间断空格
// 换成普通空格; 没有剪贴板 API 或写入被拒时什么也不显示 (v2 只记进 error, Snippet 不读它)
const COPIED_MS = 2000

const useCopied = () => {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = (value: string) => {
    if (!('clipboard' in navigator)) {
      return
    }
    navigator.clipboard
      .writeText(value.replace(/\u00A0/g, ' '))
      .then(() => {
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setCopied(false), COPIED_MS)
        setCopied(true)
      })
      .catch(() => {})
  }

  return { copied, copy }
}

export const Snippet = ({
  children,
  variant,
  color,
  size,
  copyIcon,
  disableCopy = false,
  className
}: SnippetProps) => {
  const { copied, copy } = useCopied()
  const slots = v2Slots(v2SnippetRac, {
    variant,
    color,
    size,
    disableAnimation: false
  })

  // 属性的先后照 v2 (服务端标记逐字可比)。符号是 "", 但 v2 照样渲染一个空的符号 span
  return (
    <div className={cn(slots.base, className)}>
      <pre className={slots.pre}>
        <span className={slots.symbol} />
        {children}
      </pre>
      {/* v2 把提示的 isDisabled 写成 copied || disableCopy, 但那个组件是按提示属性的 JSON 记忆的,
          copied 停在第一次渲染时的 false: 实际效果只看 disableCopy, 这里照实际效果写 */}
      <Tooltip
        offset={15}
        delay={1000}
        content={COPY_LABEL}
        color={color ?? 'default'}
        isDisabled={disableCopy}
      >
        <KunButton
          aria-label={COPY_LABEL}
          size="sm"
          variant="light"
          isDisabled={disableCopy}
          onPress={() => {
            // v2 的 onCopy: 禁用时不复制; 内容是字符串时就复制这段字符串
            if (!disableCopy) {
              copy(children)
            }
          }}
          isIconOnly
          data-copied={copied ? 'true' : undefined}
          className={slots.copyButton}
        >
          <CheckLinearIcon className={slots.checkIcon} />
          {copyIcon ? (
            cloneElement(copyIcon, { className: slots.copyIcon })
          ) : (
            <CopyLinearIcon className={slots.copyIcon} />
          )}
        </KunButton>
      </Tooltip>
    </div>
  )
}
