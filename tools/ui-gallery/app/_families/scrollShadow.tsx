'use client'

import { useLayoutEffect, useRef } from 'react'
import { Checkbox } from '~/components/ui/Checkbox'
import { Chip } from '~/components/ui/Chip'
import { ScrollShadow } from '~/components/ui/ScrollShadow'
import { GalleryCells } from '../_gallery/Cells'
import type { ReactNode } from 'react'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

const noop = () => {}

const TAGS = [
  '纯爱',
  '悬疑',
  '校园',
  '奇幻',
  '日常',
  '治愈',
  '科幻',
  '推理',
  '恋爱',
  '战斗',
  '后宫',
  '百合',
  '剧情',
  '音乐',
  '历史',
  '恐怖',
  '致郁',
  '搞笑',
  '异世界',
  '青梅竹马'
].map((name, index) => ({ id: index + 1, name, count: 180 - index * 7 }))

// 标签 / 会社关联编辑器的候选列表 (components/patch/introduction/term/PatchTermEditor.tsx):
// 最高 400px, 超出部分滚动, 上下边缘按滚动位置淡出
const TermList = ({ rows }: { rows: typeof TAGS }) => (
  <ScrollShadow className="max-h-[400px]">
    <div className="space-y-2">
      {rows.map((item) => (
        <div
          key={item.id}
          className="flex items-start gap-2 p-2 rounded-lg hover:bg-default-100"
        >
          <Checkbox isSelected={item.id % 3 === 1} onValueChange={noop}>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="font-medium">{item.name}</span>
                <Chip size="sm" variant="flat">
                  {item.count} 个 Galgame
                </Chip>
              </div>
            </div>
          </Checkbox>
        </div>
      ))}
    </div>
  </ScrollShadow>
)

// 对照页的脚手架, 不是调用点的一部分: 挂载后把里面的滚动容器 (ScrollShadow 的根元素) 滚到中间或底部,
// 遮罩随滚动事件更新。滚动距离取整, 两次截图滚到同一处
const ScrolledTo = ({
  position,
  children
}: {
  position: 'middle' | 'bottom'
  children: ReactNode
}) => {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const scroller = ref.current?.firstElementChild
    if (!(scroller instanceof HTMLElement)) return
    const max = scroller.scrollHeight - scroller.clientHeight
    scroller.scrollTop = position === 'bottom' ? max : Math.round(max / 2)
  }, [position])
  return <div ref={ref}>{children}</div>
}

const cases: GalleryCase[] = [
  // 顶部: 只有下边缘淡出
  { id: 'ss-term-top', node: <TermList rows={TAGS} /> },
  // 中间: 上下都淡出
  {
    id: 'ss-term-middle',
    node: (
      <ScrolledTo position="middle">
        <TermList rows={TAGS} />
      </ScrolledTo>
    )
  },
  // 底部: 只有上边缘淡出
  {
    id: 'ss-term-bottom',
    node: (
      <ScrolledTo position="bottom">
        <TermList rows={TAGS} />
      </ScrolledTo>
    )
  },
  // 不到 400px: 不滚动, 不淡出
  { id: 'ss-term-few', node: <TermList rows={TAGS.slice(0, 3)} /> }
].map((item) => ({ width: 320, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'term', title: '关联编辑器候选列表', cases }
]

export const ScrollShadowFamily = () => (
  <GalleryCells family="scroll-shadow" groups={GROUPS} />
)
