'use client'

import { useEffect, useRef, useState } from 'react'
import { useKunPageReset } from '~/hooks/useKunPageReset'
import { kunFetchGet } from '~/utils/kunFetch'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { GalgameCard } from './Card'
import { FilterBar } from './FilterBar'
import { KunHeader } from '../kun/Header'
import { KunPagination } from '../kun/Pagination'
import { KunLoading } from '~/components/kun/Loading'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import {
  DEFAULT_GALGAME_MIN_RATING_COUNT,
  effectiveMinRatingCount,
  type GalgameSortField,
  type GalgameSortOrder
} from '~/utils/galgameFilter'

interface Props {
  initialGalgames: GalgameCard[]
  initialTotal: number
  filterEndYear: number
}

export const CardContainer = ({
  initialGalgames,
  initialTotal,
  filterEndYear
}: Props) => {
  const didSkipInitialFetch = useRef(false)

  const [galgames, setGalgames] = useState<GalgameCard[]>(initialGalgames)
  const [total, setTotal] = useState(initialTotal)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latestFetchRequestIdRef = useRef(0)
  const [selectedType, setSelectedType] = useState<string>('all')
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all')
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all')
  const [sortField, setSortField] = useState<GalgameSortField>(
    'resource_update_time'
  )
  const [sortOrder, setSortOrder] = useState<GalgameSortOrder>('desc')
  const [selectedYears, setSelectedYears] = useState<string[]>(['all'])
  const [selectedMonths, setSelectedMonths] = useState<string[]>(['all'])
  const [page, setPage] = useState(1)
  const [minRatingCount, setMinRatingCount] = useState(
    DEFAULT_GALGAME_MIN_RATING_COUNT
  )
  const withPageReset = useKunPageReset(setPage)

  const fetchGames = async () => {
    const requestId = latestFetchRequestIdRef.current + 1
    latestFetchRequestIdRef.current = requestId
    setLoading(true)
    setError(null)

    try {
      const response = await kunFetchGet('/galgame', {
        selectedType,
        selectedLanguage,
        selectedPlatform,
        sortField,
        sortOrder,
        page,
        limit: 24,
        yearString: JSON.stringify(selectedYears),
        monthString: JSON.stringify(selectedMonths),
        minRatingCount: effectiveMinRatingCount(sortField, minRatingCount)
      })

      if (requestId !== latestFetchRequestIdRef.current) {
        return
      }

      if (typeof response === 'string') {
        // 不清 total: 分页器要留着, 停在没读到的这一页上
        kunErrorHandler(response, () => {})
        setGalgames([])
        setError(response)
        return
      }

      setGalgames(response.galgames)
      setTotal(response.total)
    } catch (error) {
      if (requestId !== latestFetchRequestIdRef.current) {
        return
      }
      setGalgames([])
      setError('获取 Galgame 失败, 请稍后重试')
      errorReporter(error)
    } finally {
      if (requestId === latestFetchRequestIdRef.current) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    if (!didSkipInitialFetch.current) {
      didSkipInitialFetch.current = true
      return
    }

    fetchGames()
  }, [
    sortField,
    sortOrder,
    selectedType,
    selectedLanguage,
    selectedPlatform,
    page,
    selectedYears,
    selectedMonths,
    sortField === 'rating' ? minRatingCount : null
  ])

  return (
    <div className="container mx-auto my-4 space-y-6">
      <KunHeader
        name="Galgame"
        description="这里展示了本站所有的 Galgame, 您可以使用多个条件的组合进行筛选"
      />

      <FilterBar
        selectedType={selectedType}
        setSelectedType={withPageReset(setSelectedType)}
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
        setMinRatingCount={withPageReset(setMinRatingCount)}
        endYear={filterEndYear}
      />

      <KunListRegion>
        {error !== null ? (
          <KunListError message={error} onRetry={() => void fetchGames()} />
        ) : loading && !galgames.length ? (
          // 平时加载期间留着上一次的卡片; 失败时已经清掉了, 重试期间没有卡片可留
          <KunLoading
            hint="正在获取 Galgame 数据..."
            className="h-auto min-h-[50vh]"
          />
        ) : (
          <div className="grid grid-cols-2 gap-2 mx-auto mb-8 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {galgames.map((pa) => (
              <GalgameCard key={pa.id} game={pa} />
            ))}
          </div>
        )}
      </KunListRegion>

      {total > 24 && (
        <div className="flex justify-center">
          <KunPagination
            total={Math.ceil(total / 24)}
            page={page}
            onPageChange={setPage}
            isLoading={loading}
          />
        </div>
      )}
    </div>
  )
}
