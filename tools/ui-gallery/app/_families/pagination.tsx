'use client'

import { Pagination } from '~/components/ui/Pagination'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

const noop = () => {}

// 受控, onChange 是空函数: 截图时按下格子也不会换页 (按住之后拖开再松手, 本来也不触发)。
// v2 的高亮 (cursor) 要等 IntersectionObserver 报告 nav 进入视口之后才就位, 之前是透明的:
// 每个状态等 700ms 再截 (waitMs)。

// 楼层回复的分页 (components/patch/comment/CommentReplyPager.tsx)。同一行左边站点上是「收起回复」按钮
// (KunButton sm: h-8、px-3、gap-2、16px 图标加四个 12px 的字, 约 96×32), 这里换成同样大小、不能聚焦的
// 占位: 这一行是 justify-between, 拿掉它分页就跑到行首; 是按钮的话 Tab 键先落在它上面, 聚焦态截不到分页
const BUTTON_STAND_IN = { width: 96, height: 32 } as const

const ReplyPager = ({ page }: { page: number }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 pl-4">
    <span style={BUTTON_STAND_IN} />
    <Pagination
      aria-label="鲲 的评论的回复分页"
      size="sm"
      isCompact
      showControls
      siblings={0}
      total={12}
      page={page}
      onChange={noop}
    />
  </div>
)

// 讨论版的分页 (components/patch/comment/Comments.tsx): 页数多、两边都有省略号。九格约 356px,
// 比 390 视口下的格子宽: nav 横向溢出, 就位时把当前页滚到起始边 (手机上也是这样)
const CommentsPager = ({ isDisabled }: { isDisabled: boolean }) => (
  <div className="flex justify-center mt-4">
    <Pagination
      total={20}
      page={10}
      onChange={noop}
      showControls
      isDisabled={isDisabled}
    />
  </div>
)

// 收藏夹弹窗里的分页 (components/patch/header/button/favorite/FavoriteModal.tsx)
const FavoritePager = () => (
  <div className="flex justify-center">
    <Pagination
      total={4}
      page={1}
      onChange={noop}
      isDisabled={false}
      size="sm"
    />
  </div>
)

// 悬停 / 按下对着第一个不是当前页、也不是省略号的页码格
const PAGE_ITEM =
  'li[data-slot="item"]:not([data-active]):not([class~="group"])'

// 省略号格 (悬停时换成双箭头): 一格只有一个悬停目标, 另起一格只截悬停
const DOTS = 'li[class~="group"]'

const items: GalleryCase[] = [
  { id: 'p1-reply-first', node: <ReplyPager page={1} /> },
  { id: 'p1-reply-middle', node: <ReplyPager page={6} /> },
  { id: 'p1-reply-last', node: <ReplyPager page={12} /> },
  { id: 'p2-comments', node: <CommentsPager isDisabled={false} /> },
  { id: 'p2-comments-disabled', node: <CommentsPager isDisabled /> },
  { id: 'p3-favorite', node: <FavoritePager /> }
].map((item) => ({ states: BUTTON_STATES, target: PAGE_ITEM, ...item }))

const dots: GalleryCase[] = [
  { id: 'p1-reply-first-dots', node: <ReplyPager page={1} /> },
  { id: 'p1-reply-middle-dots', node: <ReplyPager page={6} /> },
  { id: 'p1-reply-last-dots', node: <ReplyPager page={12} /> },
  { id: 'p2-comments-dots', node: <CommentsPager isDisabled={false} /> }
].map((item) => ({ states: ['hover'] as const, target: DOTS, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  {
    key: 'call-sites',
    title: '调用点',
    cases: items.map((item) => ({ width: 360, waitMs: 700, ...item }))
  },
  {
    key: 'dots',
    title: '省略号悬停',
    cases: dots.map((item) => ({ width: 360, waitMs: 700, ...item }))
  }
]

export const PaginationFamily = () => (
  <GalleryCells family="pagination" groups={GROUPS} />
)
