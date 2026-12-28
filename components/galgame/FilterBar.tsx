'use client'

import { memo, startTransition, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger
} from '~/components/ui/Dropdown'
import { KunButton } from '~/components/ui/Button'
import { Card, CardHeader, CardBody } from '~/components/ui/Card'
import { Divider } from '~/components/ui/Divider'
import { Skeleton } from '~/components/ui/Skeleton'
import { ArrowDownAZ, ArrowUpAZ, ChevronDown, ChevronUp } from 'lucide-react'
import {
  DEFAULT_GALGAME_MIN_RATING_COUNT,
  GALGAME_SORT_FIELDS,
  GALGAME_SORT_FIELD_HINT,
  GALGAME_SORT_FIELD_LABEL,
  type GalgameSearchSortField,
  type GalgameSortField,
  type GalgameSortOrder
} from '~/utils/galgameFilter'
import type { AdvancedFilterPanelProps } from './AdvancedFilterPanel'

// 高级筛选面板默认收起, 却连带 Select / Listbox / 虚拟列表约 22KB gz 进入
// /galgame、/search、/tag/[id]、/company/[id] 首屏. 改为按需加载, 悬停与聚焦时预热
const loadAdvancedFilterPanel = () => import('./AdvancedFilterPanel')

const AdvancedFilterPanel = dynamic(
  () => loadAdvancedFilterPanel().then((mod) => mod.AdvancedFilterPanel),
  { loading: () => <AdvancedFilterPanelFallback /> }
)

const preloadAdvancedFilterPanel = () => {
  void loadAdvancedFilterPanel()
}

// 与面板同高 (两行带外置标签的 sm 控件 + 底部重置栏), 块未到时先占位, 避免到达后再把卡片列表推下去
const AdvancedFilterPanelFallback = () => (
  <>
    <Divider />
    <CardBody className="gap-4 pt-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-14 rounded-small" />
        <Skeleton className="h-14 rounded-small" />
        <Skeleton className="h-14 rounded-small" />
        <Skeleton className="h-14 rounded-small" />
        <Skeleton className="h-14 rounded-small" />
        <Skeleton className="h-14 rounded-small" />
      </div>
      <div className="flex items-center justify-end border-t border-default-100 pt-3">
        <Skeleton className="h-8 w-24 rounded-small" />
      </div>
    </CardBody>
  </>
)

// 排序下拉的选项。/search 传自己的取值表 (多一项「相关度」), 其余几页不传, 用共用的那张
type SortFieldProps =
  | {
      sortFields?: undefined
      sortField: GalgameSortField
      setSortField: (option: GalgameSortField) => void
    }
  | {
      sortFields: readonly GalgameSearchSortField[]
      sortField: GalgameSearchSortField
      setSortField: (option: GalgameSearchSortField) => void
    }

type Props = Omit<
  AdvancedFilterPanelProps,
  'defaultMinRatingCount' | 'sortField'
> &
  SortFieldProps & {
    sortOrder: GalgameSortOrder
    setSortOrder: (direction: GalgameSortOrder) => void
    defaultMinRatingCount?: number
  }

export const FilterBar = memo(function FilterBar({
  selectedType,
  setSelectedType,
  sortFields = GALGAME_SORT_FIELDS,
  sortField,
  setSortField,
  sortOrder,
  setSortOrder,
  selectedLanguage,
  setSelectedLanguage,
  selectedPlatform,
  setSelectedPlatform,
  selectedYears,
  setSelectedYears,
  selectedMonths,
  setSelectedMonths,
  minRatingCount,
  setMinRatingCount,
  defaultMinRatingCount = DEFAULT_GALGAME_MIN_RATING_COUNT,
  endYear
}: Props) {
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false)
  const ratingFilterActive =
    sortField === 'rating' && minRatingCount !== defaultMinRatingCount

  // 相关度没有方向: 按钮禁用, 固定显示降序 (最相关的在前), 不管之前选的是哪个方向
  const sortsByRelevance = sortField === 'relevance'
  const shownSortOrder = sortsByRelevance ? 'desc' : sortOrder

  const hasActiveFilters =
    selectedType !== 'all' ||
    selectedLanguage !== 'all' ||
    selectedPlatform !== 'all' ||
    !selectedYears.includes('all') ||
    !selectedMonths.includes('all') ||
    ratingFilterActive

  const toggleAdvancedFilters = () => {
    // 在 transition 里挂载懒加载面板: 块已预热时 React 会等 import() 在微任务里
    // 完成而不先提交 fallback, 从而绕开 Suspense 揭示的 300ms 节流
    startTransition(() => {
      setShowAdvancedFilters((current) => !current)
    })
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex justify-between gap-3 w-full">
          <div className="flex gap-3">
            <Dropdown>
              <DropdownTrigger>
                <KunButton
                  variant="flat"
                  className="w-full justify-between text-sm"
                  endContent={<ChevronDown className="size-4" />}
                >
                  {GALGAME_SORT_FIELD_LABEL[sortField]}
                </KunButton>
              </DropdownTrigger>
              <DropdownMenu
                aria-label="排序选项"
                selectedKeys={new Set([sortField])}
                onAction={(key) => setSortField(key as GalgameSortField)}
                selectionMode="single"
                className="min-w-[200px]"
              >
                {sortFields.map((field) => (
                  <DropdownItem
                    key={field}
                    textValue={GALGAME_SORT_FIELD_LABEL[field]}
                    className="text-default-700"
                  >
                    {GALGAME_SORT_FIELD_LABEL[field]}
                    {GALGAME_SORT_FIELD_HINT[field] && (
                      <span className="text-xs text-default-500">
                        {' '}
                        {GALGAME_SORT_FIELD_HINT[field]}
                      </span>
                    )}
                  </DropdownItem>
                ))}
              </DropdownMenu>
            </Dropdown>

            <KunButton
              variant="flat"
              className="text-sm shrink-0"
              isDisabled={sortsByRelevance}
              onPress={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
              startContent={
                shownSortOrder === 'asc' ? (
                  <ArrowUpAZ className="size-4" />
                ) : (
                  <ArrowDownAZ className="size-4" />
                )
              }
            >
              <span className="sm:hidden">
                {shownSortOrder === 'asc' ? '升序' : '降序'}
              </span>
              <span className="hidden sm:inline">
                {shownSortOrder === 'asc' ? '升序' : '降序'}
              </span>
            </KunButton>
          </div>

          <KunButton
            variant={showAdvancedFilters ? 'solid' : 'flat'}
            className="sm:w-auto text-sm"
            onPress={toggleAdvancedFilters}
            onPointerEnter={preloadAdvancedFilterPanel}
            onFocus={preloadAdvancedFilterPanel}
            endContent={
              showAdvancedFilters ? (
                <ChevronUp className="size-4" />
              ) : (
                <ChevronDown className="size-4" />
              )
            }
            color={hasActiveFilters ? 'primary' : 'default'}
          >
            高级筛选
          </KunButton>
        </div>
      </CardHeader>

      {showAdvancedFilters && (
        <AdvancedFilterPanel
          selectedType={selectedType}
          setSelectedType={setSelectedType}
          sortField={sortField}
          selectedLanguage={selectedLanguage}
          setSelectedLanguage={setSelectedLanguage}
          selectedPlatform={selectedPlatform}
          setSelectedPlatform={setSelectedPlatform}
          selectedYears={selectedYears}
          setSelectedYears={setSelectedYears}
          selectedMonths={selectedMonths}
          setSelectedMonths={setSelectedMonths}
          minRatingCount={minRatingCount}
          setMinRatingCount={setMinRatingCount}
          defaultMinRatingCount={defaultMinRatingCount}
          endYear={endYear}
        />
      )}
    </Card>
  )
})
