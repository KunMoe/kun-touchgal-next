'use client'

import { useId } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { cn } from '~/utils/cn'
import type { ReactNode } from 'react'

interface Props {
  // false 时没有开关, 原样渲染正文
  isSpoiler: boolean
  isRevealed: boolean
  onRevealedChange: (isRevealed: boolean) => void
  // 开关上的文字, 揭示前一句、揭示后一句; 它就是按钮的可及名
  labels: { reveal: string; hide: string }
  // 开关与正文之间的间距这类排版, 加在外层容器上
  className?: string
  children: ReactNode
}

// 剧透揭示的唯一写法 (评论、详情页的评价、个人主页的评价): 开关是原生 <button>, 带 aria-expanded
// 与指向正文的 aria-controls, 回车 / 空格由浏览器派发成点击。揭示前后渲染的是树上同一个位置的同一个
// 按钮, 只换文字与图标: 在两个分支里各写一个元素 (曾经的「提前 return 换整棵子树」) 会让按下之后
// 焦点掉到 body。正文只在揭示之后才进 DOM、隐藏时卸载, 宿主量高度的 effect 靠这一点重跑, 不要改成
// hidden 常驻。不用 KunButton: 它的外观是按钮的类名表 (不换行、按下缩放、固定高度), 画不出整行的提示条
export const KunSpoilerGate = ({
  isSpoiler,
  isRevealed,
  onRevealedChange,
  labels,
  className,
  children
}: Props) => {
  const bodyId = useId()

  if (!isSpoiler) {
    return children
  }

  const Icon = isRevealed ? Eye : EyeOff

  return (
    <div className={cn('space-y-2', className)}>
      <button
        type="button"
        aria-expanded={isRevealed}
        aria-controls={bodyId}
        onClick={() => onRevealedChange(!isRevealed)}
        className="relative block w-full cursor-pointer rounded-lg border border-warning-200 bg-warning-50 p-2 text-left transition-colors outline-hidden hover:bg-warning-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dark:border-warning-500/20 dark:bg-warning-100/10 dark:hover:bg-warning-100/20"
      >
        <span className="flex items-center gap-1.5 text-warning-600 dark:text-warning-500">
          <Icon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="text-xs font-medium">
            {isRevealed ? labels.hide : labels.reveal}
          </span>
        </span>
      </button>

      {isRevealed && <div id={bodyId}>{children}</div>}
    </div>
  )
}
