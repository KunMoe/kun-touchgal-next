'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { useKunPageReset } from '~/hooks/useKunPageReset'
import { kunFetchPost } from '~/utils/kunFetch'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { KunHeader } from '~/components/kun/Header'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { GalgameCard } from '~/components/galgame/Card'
import { useSearchStore } from '~/store/searchStore'
import {
  SEARCH_HISTORY_HINT_ID,
  SEARCH_HISTORY_LISTBOX_ID,
  SearchHistory,
  getSearchHistoryOptionId
} from './SearchHistory'
import { KunPagination } from '~/components/kun/Pagination'
import {
  SEARCH_SUGGESTION_HINT_ID,
  SEARCH_SUGGESTION_LISTBOX_ID,
  SearchSuggestion,
  getSearchSuggestionOptionId
} from './Suggestion'
import { SearchOption } from './Option'
import { useDebounce } from 'use-debounce'
import { SearchInput } from './Input'
import { FilterBar } from '~/components/galgame/FilterBar'
import { GalgameCardSkeleton } from '~/components/galgame/CardSkeleton'
import { useSettingStore } from '~/store/settingStore'
import { cn } from '~/utils/cn'
import {
  DEFAULT_GALGAME_MIN_RATING_COUNT,
  DEFAULT_GALGAME_SEARCH_SORT_FIELD,
  GALGAME_SEARCH_SORT_FIELDS,
  effectiveMinRatingCount,
  kunShouldResetEnginePage,
  kunShouldResetOverflowPage,
  type GalgameSearchSortField,
  type GalgameSortOrder
} from '~/utils/galgameFilter'
import type { FocusEvent } from 'react'
import type { SearchPopupBinding, SearchPopupNav } from './popup'
import type {
  GalgameSearchEngine,
  SearchSuggestionType
} from '~/types/api/search'

const MAX_HISTORY_ITEMS = 10

interface Props {
  filterEndYear: number
}

export const SearchPage = ({ filterEndYear }: Props) => {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const latestSearchRequestIdRef = useRef(0)
  const firstPageEngineRef = useRef<GalgameSearchEngine | null>(null)
  const [query, setQuery] = useState('')
  const [debouncedQuery] = useDebounce(query, 500)
  const [hasSearched, setHasSearched] = useState(false)
  const [games, setGames] = useState<GalgameCard[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1)
  const suggestionNavRef = useRef<SearchPopupNav | null>(null)
  const [activeHistoryIndex, setActiveHistoryIndex] = useState(-1)
  const historyNavRef = useRef<SearchPopupNav | null>(null)
  const [selectedSuggestions, setSelectedSuggestions] = useState<
    SearchSuggestionType[]
  >([])

  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [selectedType, setSelectedType] = useState<string>('all')
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all')
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all')
  const [sortField, setSortField] = useState<GalgameSearchSortField>(
    DEFAULT_GALGAME_SEARCH_SORT_FIELD
  )
  const [sortOrder, setSortOrder] = useState<GalgameSortOrder>('desc')
  const [selectedYears, setSelectedYears] = useState<string[]>(['all'])
  const [selectedMonths, setSelectedMonths] = useState<string[]>(['all'])
  const [minRatingCount, setMinRatingCount] = useState(
    DEFAULT_GALGAME_MIN_RATING_COUNT
  )
  const [debouncedMinRatingCount] = useDebounce(minRatingCount, 400)
  const withPageReset = useKunPageReset(setPage)

  const [showHistory, setShowHistory] = useState(false)
  const searchData = useSearchStore((state) => state.data)
  const setSearchData = useSearchStore((state) => state.setData)
  const [isSearchStoreHydrated, setIsSearchStoreHydrated] = useState(false)

  const settings = useSettingStore((state) => state.data)
  const isNSFWEnabled =
    settings.kunNsfwEnable === 'nsfw' || settings.kunNsfwEnable === 'all'

  useEffect(() => {
    const persist = useSearchStore.persist
    if (!persist || persist.hasHydrated()) {
      setIsSearchStoreHydrated(true)
      return
    }

    let cancelled = false
    const hydrateSearchStore = async () => {
      await persist.rehydrate()
      if (!cancelled) {
        setIsSearchStoreHydrated(true)
      }
    }

    void hydrateSearchStore()

    return () => {
      cancelled = true
    }
  }, [])

  const addToHistory = (suggestions: SearchSuggestionType[]) => {
    if (suggestions.length === 0) {
      return
    }

    const entryKey = suggestions
      .map((s) => `${s.mode}:${s.type}:${s.name}`)
      .sort()
      .join('|')

    const newHistory = [
      suggestions,
      ...searchData.searchHistory.filter((item) => {
        const itemKey = item
          .map((s) => `${s.mode}:${s.type}:${s.name}`)
          .sort()
          .join('|')
        return itemKey !== entryKey
      })
    ].slice(0, MAX_HISTORY_ITEMS)

    setSearchData({ ...searchData, searchHistory: newHistory })
  }

  const handleSearch = async (currentPage = page) => {
    if (!selectedSuggestions.length) {
      return
    }

    const requestId = latestSearchRequestIdRef.current + 1
    latestSearchRequestIdRef.current = requestId

    setLoading(true)
    setError(null)
    setShowHistory(false)
    setShowSuggestions(false)

    try {
      const response = await kunFetchPost('/search', {
        queryString: JSON.stringify(selectedSuggestions),
        limit: 12,
        searchOption: {
          searchInIntroduction: searchData.searchInIntroduction,
          searchInAlias: searchData.searchInAlias,
          searchInTag: searchData.searchInTag
        },

        page: currentPage,
        selectedType,
        selectedLanguage,
        selectedPlatform,
        sortField,
        sortOrder,
        selectedYears,
        selectedMonths,
        minRatingCount: effectiveMinRatingCount(
          sortField,
          debouncedMinRatingCount
        )
      })

      if (requestId !== latestSearchRequestIdRef.current) {
        return
      }

      if (typeof response === 'string') {
        // 不清 total: 分页器要留着, 停在没读到的这一页上
        kunErrorHandler(response, () => {})
        setGames([])
        setError(response)
        setHasSearched(true)
        return
      }

      const galgames = Array.isArray(response.galgames) ? response.galgames : []
      const nextTotal = typeof response.total === 'number' ? response.total : 0

      if (
        kunShouldResetOverflowPage(nextTotal, galgames.length, currentPage) ||
        kunShouldResetEnginePage(
          firstPageEngineRef.current,
          response.engine,
          currentPage
        )
      ) {
        setPage(1)
        return
      }
      if (currentPage === 1) {
        firstPageEngineRef.current = response.engine
      }

      setGames(galgames)
      setTotal(nextTotal)
      setHasSearched(true)
      if (isSearchStoreHydrated) {
        addToHistory(selectedSuggestions)
      }
    } catch (error) {
      if (requestId !== latestSearchRequestIdRef.current) {
        return
      }

      setGames([])
      setError('搜索失败, 请稍后重试')
      setHasSearched(true)
      errorReporter(error)
    } finally {
      if (requestId === latestSearchRequestIdRef.current) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    return () => {
      latestSearchRequestIdRef.current += 1
    }
  }, [])

  // 历史弹层只在 store 水合之后、且有历史时才真正画出来
  const isHistoryOpen =
    isSearchStoreHydrated && showHistory && searchData.searchHistory.length > 0

  useEffect(() => {
    if (!showSuggestions) {
      setActiveSuggestionIndex(-1)
    }
  }, [showSuggestions])

  useEffect(() => {
    if (!isHistoryOpen) {
      setActiveHistoryIndex(-1)
    }
  }, [isHistoryOpen])

  const handleSearchAreaBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null
    if (next && event.currentTarget.contains(next)) {
      return
    }
    setShowSuggestions(false)
    setShowHistory(false)
  }

  // 两个弹层互斥 (Input 的 syncDropdownVisibility); 输入框的方向键、回车、Delete 与
  // combobox 的 aria-* 只交给当前打开的那一个
  const popup: SearchPopupBinding | null = showSuggestions
    ? {
        listboxId: SEARCH_SUGGESTION_LISTBOX_ID,
        hintId: SEARCH_SUGGESTION_HINT_ID,
        activeDescendantId:
          activeSuggestionIndex >= 0
            ? getSearchSuggestionOptionId(activeSuggestionIndex)
            : undefined,
        navRef: suggestionNavRef
      }
    : isHistoryOpen
      ? {
          listboxId: SEARCH_HISTORY_LISTBOX_ID,
          hintId: SEARCH_HISTORY_HINT_ID,
          activeDescendantId:
            activeHistoryIndex >= 0
              ? getSearchHistoryOptionId(activeHistoryIndex)
              : undefined,
          navRef: historyNavRef
        }
      : null

  useEffect(() => {
    if (selectedSuggestions.length) {
      handleSearch()
    } else {
      latestSearchRequestIdRef.current += 1
      setGames([])
      setHasSearched(false)
      setPage(1)
      setTotal(0)
      setError(null)
      setLoading(false)
    }
  }, [
    page,
    selectedType,
    selectedLanguage,
    selectedPlatform,
    sortField,
    sortOrder,
    selectedYears,
    selectedMonths,
    sortField === 'rating' ? debouncedMinRatingCount : null,
    selectedSuggestions,
    searchData.searchInAlias,
    searchData.searchInIntroduction,
    searchData.searchInTag,
    isSearchStoreHydrated
  ])
  return (
    <div className="relative w-full my-4 space-y-6">
      <KunHeader
        name="搜索 Galgame"
        headerEndContent={isSearchStoreHydrated ? <SearchOption /> : null}
        endContent={
          <div className="text-default-500">
            <p>使用游戏标题的一部分作为关键词搜索更容易找到游戏。</p>
            <p>
              您可以使用多个关键词、标签和会社的组合进行搜索，也可以排除其中任意项。
            </p>
          </div>
        }
      />

      <div className="relative space-y-6" onBlur={handleSearchAreaBlur}>
        <SearchInput
          inputRef={inputRef}
          query={query}
          setQuery={setQuery}
          setShowSuggestions={setShowSuggestions}
          selectedSuggestions={selectedSuggestions}
          setSelectedSuggestions={withPageReset(setSelectedSuggestions)}
          setShowHistory={setShowHistory}
          popup={popup}
        />

        {showSuggestions && (
          <SearchSuggestion
            inputRef={inputRef}
            query={query}
            debouncedQuery={debouncedQuery}
            setQuery={setQuery}
            setSelectedSuggestions={withPageReset(setSelectedSuggestions)}
            activeIndex={activeSuggestionIndex}
            setActiveIndex={setActiveSuggestionIndex}
            navRef={suggestionNavRef}
          />
        )}

        {isHistoryOpen && (
          <SearchHistory
            inputRef={inputRef}
            setSelectedSuggestions={withPageReset(setSelectedSuggestions)}
            setShowHistory={setShowHistory}
            activeIndex={activeHistoryIndex}
            setActiveIndex={setActiveHistoryIndex}
            navRef={historyNavRef}
          />
        )}
      </div>

      <FilterBar
        selectedType={selectedType}
        setSelectedType={withPageReset(setSelectedType)}
        sortFields={GALGAME_SEARCH_SORT_FIELDS}
        sortField={sortField}
        setSortField={withPageReset(setSortField)}
        sortOrder={sortOrder}
        setSortOrder={withPageReset(setSortOrder)}
        selectedLanguage={selectedLanguage}
        setSelectedLanguage={withPageReset(setSelectedLanguage)}
        selectedPlatform={selectedPlatform}
        setSelectedPlatform={withPageReset(setSelectedPlatform)}
        selectedYears={selectedYears}
        setSelectedYears={withPageReset(setSelectedYears)}
        selectedMonths={selectedMonths}
        setSelectedMonths={withPageReset(setSelectedMonths)}
        minRatingCount={minRatingCount}
        // 该值经 400ms debounce 后才进入查询依赖, 包 withPageReset 会让 page
        // 先于 debounced 值变化, 多发一次用旧阈值的请求
        setMinRatingCount={setMinRatingCount}
        endYear={filterEndYear}
      />

      <p
        aria-live="polite"
        className={cn(
          'text-sm text-default-500',
          (loading || !hasSearched || !games.length) && 'sr-only'
        )}
      >
        {loading
          ? '正在搜索中'
          : hasSearched && error === null
            ? games.length
              ? `共 ${total} 个结果`
              : '未找到相关内容'
            : ''}
      </p>

      <KunListRegion>
        {loading ? (
          <div>
            <div
              aria-hidden="true"
              className="mb-6 h-5 w-28 animate-pulse rounded-lg bg-default-200 motion-reduce:animate-none"
            />
            <div className="grid grid-cols-2 gap-2 mx-auto mb-8 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 12 }, (_, index) => (
                <GalgameCardSkeleton key={index} />
              ))}
            </div>
          </div>
        ) : error !== null ? (
          <KunListError message={error} onRetry={() => void handleSearch()} />
        ) : (
          <div>
            <div className="grid grid-cols-2 gap-2 mx-auto mb-8 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {games.map((pa) => (
                <GalgameCard key={pa.id} game={pa} />
              ))}
            </div>

            {hasSearched && games.length === 0 && (
              <div className="flex flex-col items-center justify-center space-y-4 size-full">
                <Image
                  className="rounded-2xl"
                  src="/null.webp"
                  alt="未找到相关内容"
                  width={150}
                  height={150}
                  priority
                />
                <div className="space-y-1 text-center">
                  <p>未找到相关内容</p>
                  <p>
                    {isNSFWEnabled
                      ? '请尝试使用游戏的日文原名搜索'
                      : '请尝试使用游戏的日文原名搜索或打开 NSFW'}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </KunListRegion>

      {total > 12 && (
        <div className="flex justify-center">
          <KunPagination
            total={Math.ceil(total / 12)}
            page={page}
            onPageChange={setPage}
            isLoading={loading}
            scrollOnPageTurnOnly
          />
        </div>
      )}
    </div>
  )
}
