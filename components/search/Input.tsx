'use client'

import { useEffect, useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Chip } from '~/components/ui/Chip'
import { Tooltip } from '~/components/ui/Tooltip'
import { cn } from '~/utils/cn'
import { isKunEnterKey, isKunImeEnter } from '~/utils/kunKeyboard'
import type { SearchPopupBinding } from './popup'
import type { SearchSuggestionType } from '~/types/api/search'
import type {
  ChangeEvent,
  Dispatch,
  KeyboardEvent,
  RefObject,
  SetStateAction
} from 'react'
import { X } from 'lucide-react'

interface Props {
  inputRef: RefObject<HTMLInputElement | null>
  query: string
  setQuery: Dispatch<SetStateAction<string>>
  setShowSuggestions: Dispatch<SetStateAction<boolean>>
  selectedSuggestions: SearchSuggestionType[]
  setSelectedSuggestions: Dispatch<SetStateAction<SearchSuggestionType[]>>
  setShowHistory: Dispatch<SetStateAction<boolean>>
  // 当前打开的弹层 (建议或历史), 都没打开时为 null
  popup: SearchPopupBinding | null
}

const KEYWORD_CHIP_CLASS_NAMES = {
  content: 'cursor-pointer opacity-70 transition-opacity hover:opacity-100'
}

export const SearchInput = ({
  inputRef,
  query,
  setQuery,
  setShowSuggestions,
  selectedSuggestions,
  setSelectedSuggestions,
  setShowHistory,
  popup
}: Props) => {
  const [isFocused, setIsFocused] = useState(false)

  const syncDropdownVisibility = (
    currentQuery: string,
    currentSuggestions: SearchSuggestionType[]
  ) => {
    const hasQuery = currentQuery.trim().length > 0
    const hasSelectedSuggestions = currentSuggestions.length > 0

    setShowSuggestions(hasQuery)
    setShowHistory(!hasQuery && !hasSelectedSuggestions)
  }

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!isFocused) {
      return
    }

    syncDropdownVisibility(query, selectedSuggestions)
  }, [
    isFocused,
    query,
    selectedSuggestions,
    setShowHistory,
    setShowSuggestions
  ])

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value)
    // 同步调用使 query 清空与下拉关闭落在同一次提交,防止退格删空时闪烁;
    // focus 与程序化 setQuery 路径由上方 effect 兜底,两处缺一不可
    syncDropdownVisibility(event.target.value, selectedSuggestions)
  }

  const handleInputFocus = () => {
    setIsFocused(true)
  }

  const handleInputBlur = () => {
    setIsFocused(false)
  }

  const handleRemoveChip = (suggestionToRemove: SearchSuggestionType) => {
    setSelectedSuggestions((prevSuggestions) =>
      prevSuggestions.filter(
        (suggestion) =>
          !(
            suggestion.type === suggestionToRemove.type &&
            suggestion.name === suggestionToRemove.name
          )
      )
    )
    inputRef.current?.focus()
  }
  const handleEditKeywordChip = (suggestionToEdit: SearchSuggestionType) => {
    if (suggestionToEdit.type !== 'keyword') {
      return
    }

    setSelectedSuggestions((prevSuggestions) =>
      prevSuggestions.filter(
        (suggestion) =>
          !(
            suggestion.type === suggestionToEdit.type &&
            suggestion.name === suggestionToEdit.name
          )
      )
    )
    setQuery((currentQuery) => {
      const trimmedQuery = currentQuery.trim()
      return trimmedQuery
        ? `${trimmedQuery} ${suggestionToEdit.name}`
        : suggestionToEdit.name
    })
    setCanDeleteTag(false)
    setIsFocused(true)
    setShowHistory(false)
    setShowSuggestions(true)
    inputRef.current?.focus()
  }

  const getSuggestionLabel = (suggestion: SearchSuggestionType) => {
    const name =
      suggestion.type === 'tag'
        ? `#${suggestion.name}`
        : suggestion.type === 'company'
          ? `会社:${suggestion.name}`
          : suggestion.name

    return `${suggestion.mode === 'exclude' ? '排除 ' : ''}${name}`
  }

  const handleExecuteSearch = (
    mode: SearchSuggestionType['mode'] = 'include'
  ) => {
    if (!query.trim()) {
      return
    }
    const queryArraySplitByBlank = query
      .trim()
      .split(/\s+/)
      .map((item) => item.trim())
      .filter(Boolean)
    if (!queryArraySplitByBlank.length) {
      return
    }

    const suggestions: SearchSuggestionType[] = queryArraySplitByBlank.map(
      (q) => ({
        type: 'keyword',
        mode,
        name: q
      })
    )
    setSelectedSuggestions((prev) => {
      const keysToRemove = new Set(
        suggestions.map((s) => `${s.type}:${s.name}`)
      )
      const filtered = prev.filter(
        (item) => !keysToRemove.has(`${item.type}:${item.name}`)
      )
      return [...filtered, ...suggestions]
    })
    setQuery('')
  }

  const [canDeleteTag, setCanDeleteTag] = useState(false)
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return
    }

    const nav = popup?.navRef.current ?? null

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (nav) {
        event.preventDefault()
        nav.move(event.key === 'ArrowDown' ? 1 : -1)
      }
      return
    }

    if (event.key === 'Escape') {
      setShowSuggestions(false)
      setShowHistory(false)
      return
    }

    if (isKunEnterKey(event)) {
      // Safari 先送达 compositionend 再送达确认候选的回车, 此时 isComposing
      // 已复位, 只能靠 keyCode 229 识别
      if (isKunImeEnter(event)) {
        return
      }
      const mode = event.shiftKey ? 'exclude' : 'include'
      if (nav?.activate(mode)) {
        event.preventDefault()
        return
      }
      handleExecuteSearch(mode)
      return
    }

    // 只在历史弹层有高亮项时生效: 历史只在输入为空时显示, Delete 在空输入框里本来就什么也不做
    if (event.key === 'Delete' && nav?.remove?.()) {
      event.preventDefault()
      return
    }

    if (
      event.key === 'Backspace' &&
      selectedSuggestions.length &&
      !query.trim()
    ) {
      if (event.repeat) {
        return
      }
      if (canDeleteTag) {
        setSelectedSuggestions((prev) => prev.slice(0, -1))
        setCanDeleteTag(false)
      } else {
        setCanDeleteTag(true)
      }
      return
    }

    setCanDeleteTag(false)
  }

  const isShowClearButton = !!(query.length || selectedSuggestions.length)
  const placeholder =
    selectedSuggestions.length > 0
      ? '继续添加关键词'
      : '输入内容, 点击按钮或回车创建关键词'

  const handleClearInput = () => {
    setQuery('')
    setSelectedSuggestions([])
    setIsFocused(true)
    syncDropdownVisibility('', [])
    inputRef.current?.focus()
  }

  return (
    <div
      className={cn(
        'flex gap-2 p-3 bg-default-100 rounded-large transition-all duration-200',
        isFocused
          ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
          : ''
      )}
    >
      <div className="flex flex-wrap items-center w-full gap-2">
        {selectedSuggestions.map((suggestion, index) => (
          <Chip
            key={index}
            variant="flat"
            color={
              suggestion.mode === 'exclude'
                ? 'danger'
                : suggestion.type === 'company'
                  ? 'warning'
                  : suggestion.type === 'tag'
                    ? 'secondary'
                    : 'default'
            }
            classNames={
              suggestion.type === 'keyword'
                ? KEYWORD_CHIP_CLASS_NAMES
                : undefined
            }
            onClick={(event) => {
              const target = event.target
              if (
                suggestion.type !== 'keyword' ||
                (target instanceof Element &&
                  target.closest('[aria-label="移除"]'))
              ) {
                return
              }

              handleEditKeywordChip(suggestion)
            }}
            onClose={() => handleRemoveChip(suggestion)}
          >
            {getSuggestionLabel(suggestion)}
          </Chip>
        ))}

        <input
          ref={inputRef}
          role="combobox"
          aria-expanded={popup !== null}
          aria-controls={popup?.listboxId}
          aria-activedescendant={popup?.activeDescendantId}
          aria-autocomplete="list"
          aria-describedby={popup?.hintId}
          aria-label="搜索 Galgame"
          className="placeholder-default-500 text-default-700 min-w-[120px] flex-grow bg-transparent outline-none"
          value={query}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onBlur={handleInputBlur}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
        />

        {isShowClearButton && (
          <Tooltip content="清除搜索内容">
            <KunButton
              isIconOnly
              aria-label="清除搜索内容"
              key="delete_button"
              variant="light"
              onPress={handleClearInput}
            >
              <X />
            </KunButton>
          </Tooltip>
        )}

        <KunButton color="primary" onPress={() => handleExecuteSearch()}>
          搜索
        </KunButton>
      </div>
    </div>
  )
}
