'use client'

import {
  Bell,
  Flag,
  Heart,
  Link2,
  RefreshCw,
  Search,
  ThumbsUp,
  X
} from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { Chip } from '~/components/ui/Chip'
import { Tooltip } from '~/components/ui/Tooltip'
import { GalleryCells } from '../_gallery/Cells'
import type { ReactNode } from 'react'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

// 提示一律 isOpen 常开: 不靠悬停时机。弹层在 body 下的 portal 里, shoot.mjs 经触发元素的
// aria-describedby 找到它, 截图范围取格子与弹层的并集。格子上下留出 72px,
// 让默认 (上方) 与 bottom 的弹层都落在自己格子的范围里, 不压到相邻格子
const PAD = 72

// centered=false: 触发元素原样占满格子宽度 (块级的 <p>), 不居中包一层
const open = (
  id: string,
  node: ReactNode,
  width = 300,
  centered = true
): GalleryCase => ({
  id,
  width,
  padding: PAD,
  node: centered ? <div className="flex justify-center">{node}</div> : node
})

const cases: GalleryCase[] = [
  open(
    'chip-default',
    <Tooltip content="审核中，仅你和管理员可见" isOpen>
      <Chip color="warning" size="sm" variant="flat">
        待审核
      </Chip>
    </Tooltip>
  ),
  open(
    'chip-light-heart',
    <Tooltip content="点赞数" isOpen>
      <Chip
        className="gap-2 text-default-500"
        size="sm"
        startContent={<Heart className="size-4" />}
        variant="light"
      >
        12
      </Chip>
    </Tooltip>
  ),
  open(
    'bottom-default-ghost',
    <Tooltip color="default" content="点赞" isOpen placement="bottom">
      <KunButton className="gap-2" size="sm" variant="ghost">
        <ThumbsUp className="size-4" />3
      </KunButton>
    </Tooltip>
  ),
  open(
    'bottom-icon-sm',
    <Tooltip content="举报" isOpen placement="bottom">
      <KunButton aria-label="举报" isIconOnly size="sm" variant="light">
        <Flag className="size-4" />
      </KunButton>
    </Tooltip>
  ),
  open(
    'arrow-no-animation',
    <Tooltip
      closeDelay={0}
      content="您可以按下 Ctrl + K 快速搜索"
      disableAnimation
      isOpen
      showArrow
    >
      <KunButton aria-label="搜索" isIconOnly variant="light">
        <Search className="size-6 text-default-500" />
      </KunButton>
    </Tooltip>
  ),
  open(
    'arrow-no-animation-bell',
    <Tooltip
      closeDelay={0}
      content="您有新消息!"
      disableAnimation
      isOpen
      showArrow
    >
      <KunButton aria-label="我的消息" isIconOnly variant="light">
        <Bell className="size-6 text-default-500" />
      </KunButton>
    </Tooltip>
  ),
  open(
    'arrow-sm',
    <Tooltip closeDelay={0} content="插入链接" isOpen showArrow size="sm">
      <KunButton
        aria-label="插入链接"
        className="text-default-500"
        isIconOnly
        size="sm"
        variant="light"
      >
        <Link2 className="size-4" />
      </KunButton>
    </Tooltip>
  ),
  open(
    'arrow-flat-button',
    <Tooltip closeDelay={0} content="刷新登录会话" isOpen showArrow>
      <KunButton aria-label="刷新" isIconOnly variant="flat">
        <RefreshCw className="size-4" />
      </KunButton>
    </Tooltip>
  ),
  open(
    'offset-16-icon',
    <Tooltip content="插入视频" isOpen offset={16}>
      <Link2 className="size-6" />
    </Tooltip>
  ),
  open(
    'plain-icon-button',
    <Tooltip content="清除搜索内容" isOpen>
      <KunButton aria-label="清除" isIconOnly variant="light">
        <X className="size-4" />
      </KunButton>
    </Tooltip>
  ),
  open(
    'arrow-top-start-text',
    <Tooltip
      closeDelay={0}
      // 真实内容是整串 User-Agent; 这里取短的, 弹层不越过格子去盖相邻格子 (同一页的提示都常开)
      content="Mozilla/5.0 (Macintosh) Chrome/131.0"
      isOpen
      placement="top-start"
      showArrow
    >
      <p className="cursor-help break-all text-sm leading-6 text-default-500">
        Chrome · macOS
      </p>
    </Tooltip>,
    340,
    false
  ),
  open(
    'blur-card-content',
    <Tooltip
      classNames={{ content: ['bg-background/70 backdrop-blur-md'] }}
      closeDelay={200}
      content={
        <div className="flex items-center gap-2 p-2">
          <div
            className="size-8 rounded-full"
            style={{
              backgroundImage: 'linear-gradient(135deg, #7dd3fc, #a78bfa)'
            }}
          />
          <div>
            <p className="font-semibold">鲲</p>
            <p className="text-xs text-default-500">萌萌点 520</p>
          </div>
        </div>
      }
      delay={500}
      isOpen
      showArrow
    >
      <span className="font-semibold">鲲</span>
    </Tooltip>
  )
]

const GROUPS: readonly GalleryGroup[] = [
  { key: 'open', title: 'Tooltip (isOpen 常开)', cases }
]

export const TooltipFamily = () => (
  <GalleryCells family="tooltip" groups={GROUPS} />
)
