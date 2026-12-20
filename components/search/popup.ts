import type { RefObject } from 'react'
import type { SearchSuggestionType } from '~/types/api/search'

// 搜索框下方的两个弹层 (建议、历史) 互斥, 都是 aria-activedescendant 式的 listbox: 焦点始终
// 留在输入框里, 方向键 / 回车 / Delete 由输入框转交给当前打开的那一个。两个弹层各自持有一个
// ref, 挂载时写入、卸载时置回 null; 交给输入框哪一个由 Container 按当前可见的弹层决定, 不让
// 两个弹层写同一个 ref (那样正确性就依赖 effect 的执行顺序)
export interface SearchPopupNav {
  move: (delta: number) => void
  // 返回 false 表示没有高亮项, 输入框按自己的回车处理
  activate: (mode: SearchSuggestionType['mode']) => boolean
  // 删除高亮项 (只有历史弹层支持), 返回 false 表示什么也没删
  remove?: () => boolean
}

export interface SearchPopupBinding {
  listboxId: string
  hintId: string
  activeDescendantId: string | undefined
  navRef: RefObject<SearchPopupNav | null>
}

// 高亮项按 delta 循环移动: 未高亮 (-1) 时向下到第一项、向上到最后一项
export const stepSearchPopupIndex = (
  prev: number,
  delta: number,
  count: number
) => {
  const next = prev + delta
  if (next < 0) {
    return count - 1
  }
  if (next >= count) {
    return 0
  }
  return next
}
