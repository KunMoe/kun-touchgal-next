'use client'

import { useEffect } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Chip } from '~/components/ui/Chip'
import { Clock, X } from 'lucide-react'
import { useSearchStore } from '~/store/searchStore'
import { cn } from '~/utils/cn'
import { stepSearchPopupIndex } from './popup'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import type { SearchSuggestionType } from '~/types/api/search'
import type { SearchPopupNav } from './popup'

export const SEARCH_HISTORY_LISTBOX_ID = 'search-history-listbox'
export const SEARCH_HISTORY_HINT_ID = 'search-history-hint'
const SEARCH_HISTORY_LABEL_ID = 'search-history-label'
export const getSearchHistoryOptionId = (index: number) =>
  `search-history-option-${index}`

// 只在历史弹层打开 (输入为空、没有已选条件、历史不为空) 时挂载: 挂载期间向 navRef 登记导航,
// 卸载时置回 null, 与 SearchSuggestion 同一套协议 (./popup.ts)
interface Props {
  inputRef: RefObject<HTMLInputElement | null>
  setShowHistory: Dispatch<SetStateAction<boolean>>
  setSelectedSuggestions: Dispatch<SetStateAction<SearchSuggestionType[]>>
  activeIndex: number
  setActiveIndex: Dispatch<SetStateAction<number>>
  navRef: RefObject<SearchPopupNav | null>
}

export const SearchHistory = ({
  inputRef,
  setShowHistory,
  setSelectedSuggestions,
  activeIndex,
  setActiveIndex,
  navRef
}: Props) => {
  const searchData = useSearchStore((state) => state.data)
  const setSearchData = useSearchStore((state) => state.setData)
  const history = searchData.searchHistory
  const historyCount = history.length

  const handleHistoryClick = (historyItem: SearchSuggestionType[]) => {
    setShowHistory(false)
    setSelectedSuggestions(historyItem)
  }

  const handleHistoryDelete = (historyIndex: number) => {
    setSearchData({
      ...searchData,
      searchHistory: history.filter((_, index) => index !== historyIndex)
    })
  }

  // 删掉的是最后一项时高亮落到新的最后一项; 中间的项被删后同一位置换成下一条, 高亮不动
  useEffect(() => {
    setActiveIndex((prev) => (prev >= historyCount ? historyCount - 1 : prev))
  }, [historyCount, setActiveIndex])

  useEffect(() => {
    if (activeIndex < 0) {
      return
    }
    document
      .getElementById(getSearchHistoryOptionId(activeIndex))
      ?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  useEffect(() => {
    navRef.current = {
      move: (delta) => {
        if (!historyCount) {
          return
        }
        setActiveIndex((prev) =>
          stepSearchPopupIndex(prev, delta, historyCount)
        )
      },
      // 历史条目自带每一项的包含 / 排除, Shift + 回车不改写它
      activate: () => {
        const item = history[activeIndex]
        if (!item) {
          return false
        }
        handleHistoryClick(item)
        return true
      },
      remove: () => {
        if (!history[activeIndex]) {
          return false
        }
        handleHistoryDelete(activeIndex)
        return true
      }
    }
  })

  useEffect(() => {
    return () => {
      navRef.current = null
    }
  }, [navRef])

  return (
    // 按在弹层上 (选项、标题、滚动条) 不让输入框失焦: 失焦即关闭弹层, 选项的 click 就到不了
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- 只拦默认的焦点转移, 不是一个交互入口; 键盘路径在输入框的 onKeyDown 里
    <div
      className="absolute z-50 w-full border shadow-lg rounded-2xl bg-content1 border-default-200"
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="flex items-center justify-between p-2 border-b border-default-200">
        <span
          id={SEARCH_HISTORY_LABEL_ID}
          className="flex items-center gap-1 text-sm text-default-500"
        >
          <Clock size={16} aria-hidden="true" /> 搜索历史
        </span>
        <KunButton
          size="sm"
          variant="light"
          color="danger"
          startContent={<X size={16} />}
          onPress={() => {
            setSearchData({ ...searchData, searchHistory: [] })
            // 弹层随之卸载, 焦点不能跟着这个按钮掉到 body
            inputRef.current?.focus()
          }}
        >
          清除全部历史
        </KunButton>
      </div>

      {/* 键盘说明只给辅助技术 (输入框的 aria-describedby), 界面上不显示 */}
      <p id={SEARCH_HISTORY_HINT_ID} className="sr-only">
        ↑↓ 选择 · 回车或点击搜索 · Delete 删除 · Esc 关闭
      </p>

      <div
        id={SEARCH_HISTORY_LISTBOX_ID}
        role="listbox"
        aria-labelledby={SEARCH_HISTORY_LABEL_ID}
        className="p-1 overflow-y-auto max-h-60"
      >
        {history.map((item, index) => (
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- aria-activedescendant 的选项: 焦点在输入框上, 回车由输入框的 onKeyDown 经 navRef 转交
          <div
            key={index}
            id={getSearchHistoryOptionId(index)}
            role="option"
            aria-selected={activeIndex === index}
            className={cn(
              'flex items-center gap-2 p-2 cursor-pointer rounded-2xl',
              activeIndex === index ? 'bg-default-100' : 'hover:bg-default-100'
            )}
            onClick={() => handleHistoryClick(item)}
          >
            <Clock
              size={16}
              aria-hidden="true"
              className="shrink-0 text-default-400"
            />
            <div className="flex flex-wrap flex-1 gap-1">
              {item.map((s, i) => (
                <Chip
                  key={i}
                  size="sm"
                  variant="flat"
                  color={
                    s.mode === 'exclude'
                      ? 'danger'
                      : s.type === 'tag'
                        ? 'secondary'
                        : s.type === 'company'
                          ? 'warning'
                          : 'default'
                  }
                >
                  {s.mode === 'exclude' ? '排除 ' : ''}
                  {s.type === 'tag'
                    ? `#${s.name}`
                    : s.type === 'company'
                      ? `会社:${s.name}`
                      : s.name}
                </Chip>
              ))}
            </div>
            {/* 鼠标的快捷入口, 键盘在高亮项上按 Delete。选项的子元素是表现性的, 留在可及树里
                只会把「删除该条搜索历史」拼进每个选项的名字, 所以对辅助技术隐藏、移出 Tab 序列 */}
            <span aria-hidden="true" className="shrink-0">
              <KunButton
                isIconOnly
                size="sm"
                variant="light"
                className="text-default-400"
                aria-label="删除该条搜索历史"
                excludeFromTabOrder
                preventFocusOnPress
                onPress={() => handleHistoryDelete(index)}
              >
                <X size={16} />
              </KunButton>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
