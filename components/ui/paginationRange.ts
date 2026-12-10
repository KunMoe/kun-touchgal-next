// 分页条上排哪些格子: 照抄 v2 的 usePagination (@heroui/use-pagination 2.2.15) 的区间算法。纯函数,
// 用例在 __tests__/paginationRange.test.ts。boundaries 固定为 v2 的缺省 1: 调用点没有写它的

export type KunPaginationSlot = number | 'dots' | 'prev' | 'next'

const BOUNDARIES = 1

// 闭区间 [start, end], 与 v2 shared-utils 的 range 相同 (end < start 时为空)
const range = (start: number, end: number) =>
  Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i)

export const kunPaginationRange = ({
  total,
  page,
  siblings = 1,
  showControls = false
}: {
  total: number
  page: number
  siblings?: number
  showControls?: boolean
}): KunPaginationSlot[] => {
  const withControls = (slots: KunPaginationSlot[]): KunPaginationSlot[] =>
    showControls ? ['prev', ...slots, 'next'] : slots
  if (siblings * 2 + 3 + BOUNDARIES * 2 >= total) {
    return withControls(range(1, total))
  }
  const leftSibling = Math.max(page - siblings, BOUNDARIES)
  const rightSibling = Math.min(page + siblings, total - BOUNDARIES)
  const showLeftDots = leftSibling > BOUNDARIES + 2
  const showRightDots = rightSibling < total - (BOUNDARIES + 1)
  if (!showLeftDots && showRightDots) {
    return withControls([
      ...range(1, siblings * 2 + BOUNDARIES + 2),
      'dots',
      ...range(total - (BOUNDARIES - 1), total)
    ])
  }
  if (showLeftDots && !showRightDots) {
    // 写法照 v2 (与上一支不对称), 两支的页码个数相同: 都是 2 * siblings + 3
    const rightItemCount = BOUNDARIES + 1 + 2 * siblings
    return withControls([
      ...range(1, BOUNDARIES),
      'dots',
      ...range(total - rightItemCount, total)
    ])
  }
  return withControls([
    ...range(1, BOUNDARIES),
    'dots',
    ...range(leftSibling, rightSibling),
    'dots',
    ...range(total - BOUNDARIES + 1, total)
  ])
}

// 省略号一次跳 5 页 (v2 的 dotsJump 缺省值), 钳在 [1, total]: 当前页之前的省略号往前跳, 之后的往后跳
export const KUN_PAGINATION_DOTS_JUMP = 5

export const kunDotsTarget = (
  page: number,
  total: number,
  isBefore: boolean
) =>
  isBefore
    ? Math.max(1, page - KUN_PAGINATION_DOTS_JUMP)
    : Math.min(total, page + KUN_PAGINATION_DOTS_JUMP)
