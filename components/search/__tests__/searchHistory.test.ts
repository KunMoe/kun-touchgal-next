import { createElement, createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  SEARCH_HISTORY_HINT_ID,
  SEARCH_HISTORY_LISTBOX_ID,
  SearchHistory,
  getSearchHistoryOptionId
} from '../SearchHistory'
import { stepSearchPopupIndex } from '../popup'
import type { SearchPopupNav } from '../popup'
import type { SearchSuggestionType } from '~/types/api/search'

const HISTORY: SearchSuggestionType[][] = [
  [{ type: 'keyword', mode: 'include', name: '夏' }],
  [
    { type: 'tag', mode: 'include', name: '纯爱' },
    { type: 'company', mode: 'exclude', name: 'Key' }
  ],
  [{ type: 'keyword', mode: 'include', name: '雪' }]
]

// 服务端渲染读的是 zustand 的初始快照 (空历史), 这里直接给出 store 的切片
vi.mock('~/store/searchStore', () => ({
  useSearchStore: (
    selector: (state: { data: unknown; setData: () => void }) => unknown
  ) => selector({ data: { searchHistory: HISTORY }, setData: () => {} })
}))

// 没有 DOM 测试层: 只断言服务端标记。键盘路径 (方向键 / 回车 / Delete) 在输入框的 onKeyDown 里
// 经 navRef 转交, 焦点始终留在输入框上 (aria-activedescendant), 所以选项不可聚焦、行内的删除按钮
// 不进 Tab 序列也不进可及树 (P29-04)
const render = (activeIndex: number) =>
  renderToStaticMarkup(
    createElement(SearchHistory, {
      inputRef: createRef<HTMLInputElement>(),
      setShowHistory: () => {},
      setSelectedSuggestions: () => {},
      activeIndex,
      setActiveIndex: () => {},
      navRef: createRef<SearchPopupNav>()
    })
  )

const openTags = (html: string, pattern: RegExp) =>
  html.match(new RegExp(`<[a-z]+[^>]*${pattern.source}[^>]*>`, 'g')) ?? []

const attr = (tag: string | undefined, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag ?? '')?.[1]

describe('搜索历史弹层的 listbox 标记', () => {
  it('是带名字的 listbox, 提示文案的 id 与输入框的 aria-describedby 对得上', () => {
    const html = render(-1)
    const [listbox] = openTags(html, /role="listbox"/)

    expect(attr(listbox, 'id')).toBe(SEARCH_HISTORY_LISTBOX_ID)
    const labelId = attr(listbox, 'aria-labelledby')
    expect(labelId).toBeTruthy()
    expect(html).toMatch(
      new RegExp(`id="${labelId}"[^>]*>(?:<svg[^]*?</svg>)?\\s*搜索历史`)
    )
    expect(html).toContain(`id="${SEARCH_HISTORY_HINT_ID}"`)
  })

  it('每一条历史是一个 option, id 按位置编号, 只有高亮项 aria-selected', () => {
    const options = openTags(render(1), /role="option"/)

    expect(options).toHaveLength(HISTORY.length)
    options.forEach((tag, index) => {
      expect(attr(tag, 'id')).toBe(getSearchHistoryOptionId(index))
      expect(attr(tag, 'aria-selected')).toBe(index === 1 ? 'true' : 'false')
      expect(attr(tag, 'tabindex')).toBeUndefined()
    })
  })

  it('没有高亮项时所有 option 都是 aria-selected="false"', () => {
    const options = openTags(render(-1), /role="option"/)

    expect(options.map((tag) => attr(tag, 'aria-selected'))).toEqual(
      HISTORY.map(() => 'false')
    )
  })

  it('行内的删除按钮移出 Tab 序列且对辅助技术隐藏, 「清除全部历史」仍可 Tab 到', () => {
    const html = render(-1)
    const deletes = openTags(html, /aria-label="删除该条搜索历史"/)

    expect(deletes).toHaveLength(HISTORY.length)
    for (const tag of deletes) {
      expect(attr(tag, 'tabindex')).toBe('-1')
    }
    // 删除按钮包在 aria-hidden 的 span 里: 不把「删除该条搜索历史」拼进选项的名字
    expect(
      html.match(/<span aria-hidden="true"[^>]*><button[^>]*删除该条搜索历史/g)
    ).toHaveLength(HISTORY.length)

    const clearAll = /<button[^>]*>(?:(?!<\/button>)[^])*清除全部历史/.exec(
      html
    )?.[0]
    expect(clearAll).toBeTruthy()
    expect(attr(clearAll, 'tabindex')).not.toBe('-1')
  })
})

describe('stepSearchPopupIndex', () => {
  it('未高亮时向下到第一项、向上到最后一项', () => {
    expect(stepSearchPopupIndex(-1, 1, 3)).toBe(0)
    expect(stepSearchPopupIndex(-1, -1, 3)).toBe(2)
  })

  it('首尾循环', () => {
    expect(stepSearchPopupIndex(2, 1, 3)).toBe(0)
    expect(stepSearchPopupIndex(0, -1, 3)).toBe(2)
    expect(stepSearchPopupIndex(1, 1, 3)).toBe(2)
  })
})
