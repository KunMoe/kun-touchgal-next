// 把一个格子横向滚进它所在的滚动容器 (标签栏、分页条), 平滑滚动 (减少动态效果时瞬时)。只动这个容器, 不碰页面本身的滚动:
// 原生的 scrollIntoView 会连带滚动窗口。v2 用 scroll-into-view-if-needed 加 boundary 做这件事, 这里只
// 留两处调用用得到的横向对齐: 容器没有边框与缩放, 格子与容器之间没有别的滚动层。if-needed 只看格子
// 是否整个落在容器里 (v2 还看窗口: 格子有一截在窗口外时会把标签栏重新对齐一次, 不照抄)。
// 容器没有溢出时 scrollBy 被钳住, 什么都不动

import { kunScrollBehavior } from '~/utils/kunMotion'

type Align = 'start' | 'end'
type Mode = 'if-needed' | 'always'

export const kunScrollWithin = (
  target: HTMLElement,
  frame: HTMLElement,
  align: Align,
  mode: Mode
) => {
  const t = target.getBoundingClientRect()
  const f = frame.getBoundingClientRect()
  if (mode === 'if-needed' && t.left >= f.left && t.right <= f.right) {
    return
  }
  frame.scrollBy({
    left: align === 'start' ? t.left - f.left : t.right - f.right,
    behavior: kunScrollBehavior()
  })
}
