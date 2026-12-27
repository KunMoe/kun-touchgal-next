'use client'

import { useEffect, useRef, useState } from 'react'
import { useDebounce } from 'use-debounce'
import { useRouter } from '@bprogress/next/app'
import { User } from '~/components/ui/User'
import { KunButton } from '~/components/ui/Button'
import { Chip } from '~/components/ui/Chip'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Link } from '~/components/ui/Link'
import { Pencil, Trash2 } from 'lucide-react'
import { useKunPageReset } from '~/hooks/useKunPageReset'
import { KunHeader } from '~/components/kun/Header'
import { KunUser } from '~/components/kun/floating-card/KunUser'
import { KunLoading } from '~/components/kun/Loading'
import { GalgameCard } from '~/components/galgame/Card'
import { KunNull } from '~/components/kun/Null'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { KunPagination } from '~/components/kun/Pagination'
import { kunLazy, kunPreloadIntentProps } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import { LazyDialogFallback } from '~/components/game/header/LazyDialogFallback'
import { LazyCompanyFormModal } from '../form/LazyCompanyFormModal'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { kunFetchGet } from '~/utils/kunFetch'
import { SUPPORTED_LANGUAGE_MAP } from '~/constants/resource'
import { useUserStore } from '~/store/userStore'
import { can } from '~/constants/permission'
import { DELETED_USER_NAME } from '~/constants/user'
import { FilterBar } from '~/components/galgame/FilterBar'
import type { CompanyDetail } from '~/types/api/company'
import type { FC } from 'react'
import {
  DEFAULT_GALGAME_FILTER_SELECTION,
  DEFAULT_GALGAME_FILTER_VALUE,
  DEFAULT_GALGAME_SORT_FIELD,
  DEFAULT_GALGAME_SORT_ORDER,
  DEFAULT_TAG_COMPANY_MIN_RATING_COUNT,
  effectiveMinRatingCount,
  kunShouldResetOverflowPage,
  type GalgameSortField,
  type GalgameSortOrder
} from '~/utils/galgameFilter'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'

// 只有管理员用得到, 静态导入会让每位访客首屏多下约 2.7KB gz
const DeleteCompanyModal = kunLazy(
  () => import('./DeleteCompanyModal').then((m) => m.DeleteCompanyModal),
  {
    fallback: <LazyDialogFallback hint="正在加载弹窗..." />,
    failed: kunLazyDialogFailed
  }
)

interface Props {
  initialCompany: CompanyDetail
  initialGames: GalgameCard[]
  total: number
  filterEndYear: number
}

export const CompanyDetailContainer: FC<Props> = ({
  initialCompany,
  initialGames,
  total,
  filterEndYear
}) => {
  const { isOpen, onOpen, onClose } = useDisclosure()
  const [hasOpenedEdit, setHasOpenedEdit] = useState(false)
  const {
    isOpen: isDeleteOpen,
    onOpen: onOpenDelete,
    onClose: onCloseDelete
  } = useDisclosure()
  const [hasOpenedDelete, setHasOpenedDelete] = useState(false)

  const didSkipInitialFetch = useRef(false)
  const user = useUserStore((state) => state.user)
  const router = useRouter()
  // 筛选只活在组件里, 地址栏的查询串不读 (站内没有生产者); 初值与 SSR 取第 1 页的默认查询一致
  const [page, setPage] = useState(1)
  const [selectedType, setSelectedType] = useState<string>(
    DEFAULT_GALGAME_FILTER_VALUE
  )
  const [selectedLanguage, setSelectedLanguage] = useState<string>(
    DEFAULT_GALGAME_FILTER_VALUE
  )
  const [selectedPlatform, setSelectedPlatform] = useState<string>(
    DEFAULT_GALGAME_FILTER_VALUE
  )
  const [sortField, setSortField] = useState<GalgameSortField>(
    DEFAULT_GALGAME_SORT_FIELD
  )
  const [sortOrder, setSortOrder] = useState<GalgameSortOrder>(
    DEFAULT_GALGAME_SORT_ORDER
  )
  const [selectedYears, setSelectedYears] = useState<string[]>([
    ...DEFAULT_GALGAME_FILTER_SELECTION
  ])
  const [selectedMonths, setSelectedMonths] = useState<string[]>([
    ...DEFAULT_GALGAME_FILTER_SELECTION
  ])
  const [minRatingCount, setMinRatingCount] = useState(
    DEFAULT_TAG_COMPANY_MIN_RATING_COUNT
  )
  const [debouncedMinRatingCount] = useDebounce(minRatingCount, 400)

  const [company, setCompany] = useState(initialCompany)
  const [games, setGames] = useState<GalgameCard[]>(initialGames)
  const [totalCount, setTotalCount] = useState(total)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latestFetchRequestIdRef = useRef(0)
  const withPageReset = useKunPageReset(setPage)

  const fetchGames = async () => {
    const requestId = latestFetchRequestIdRef.current + 1
    latestFetchRequestIdRef.current = requestId

    setLoading(true)
    setError(null)

    try {
      const response = await kunFetchGet('/company/galgame', {
        companyId: company.id,
        page,
        limit: 24,
        selectedType,
        selectedLanguage,
        selectedPlatform,
        sortField,
        sortOrder,
        yearString: JSON.stringify(selectedYears),
        monthString: JSON.stringify(selectedMonths),
        minRatingCount: effectiveMinRatingCount(
          sortField,
          debouncedMinRatingCount
        )
      })

      if (requestId !== latestFetchRequestIdRef.current) {
        return
      }

      if (typeof response === 'string') {
        // 不清 totalCount: 分页器要留着, 停在没读到的这一页上
        kunErrorHandler(response, () => {})
        setError(response)
        return
      }

      if (
        kunShouldResetOverflowPage(
          response.total,
          response.galgames.length,
          page
        )
      ) {
        setPage(1)
        return
      }

      setGames(response.galgames)
      setTotalCount(response.total)
    } catch (error) {
      if (requestId !== latestFetchRequestIdRef.current) {
        return
      }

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
      // 首屏用 SSR 数据, 不 fetch
      didSkipInitialFetch.current = true
      return
    }
    fetchGames()
  }, [
    page,
    selectedType,
    selectedLanguage,
    selectedPlatform,
    sortField,
    sortOrder,
    selectedYears,
    selectedMonths,
    sortField === 'rating' ? debouncedMinRatingCount : null
  ])

  const createdDescription = (
    <>
      创建于 <KunTimeAgo date={company.created} />
    </>
  )

  return (
    <div className="w-full my-4 space-y-6">
      <KunHeader
        name={company.name}
        description={company.introduction}
        headerEndContent={
          <Chip size="lg" color="primary">
            {company.count} 个 Galgame
          </Chip>
        }
        endContent={
          <div className="flex justify-between mb-4">
            {company.user ? (
              <KunUser
                user={company.user}
                userProps={{
                  name: company.user.name,
                  description: createdDescription,
                  avatarProps: {
                    src: company.user.avatar
                  }
                }}
              />
            ) : (
              <User name={DELETED_USER_NAME} description={createdDescription} />
            )}

            {can(user, 'company.manage') && (
              <div className="flex gap-2">
                <KunButton
                  variant="flat"
                  color="primary"
                  onPress={() => {
                    setHasOpenedEdit(true)
                    onOpen()
                  }}
                  {...kunPreloadIntentProps(LazyCompanyFormModal)}
                  startContent={<Pencil />}
                >
                  编辑会社信息
                </KunButton>
                <KunButton
                  variant="flat"
                  color="danger"
                  onPress={() => {
                    setHasOpenedDelete(true)
                    onOpenDelete()
                  }}
                  {...kunPreloadIntentProps(DeleteCompanyModal)}
                  startContent={<Trash2 />}
                >
                  删除该会社
                </KunButton>
              </div>
            )}
            {/* 首次打开后保持挂载, 保留关闭动画 */}
            {hasOpenedDelete && (
              <DeleteCompanyModal
                company={company}
                isOpen={isDeleteOpen}
                onClose={onCloseDelete}
              />
            )}
            {hasOpenedEdit && (
              <LazyCompanyFormModal
                type="edit"
                company={company}
                isOpen={isOpen}
                onClose={onClose}
                onSuccess={(newCompany) => {
                  setCompany(newCompany as CompanyDetail)
                  onClose()
                  router.refresh()
                }}
              />
            )}
          </div>
        }
      />

      {company.alias.length > 0 && (
        <div>
          <h2 className="mb-2 text-lg font-semibold">别名</h2>
          <div className="flex flex-wrap gap-2">
            {company.alias.map((alias, index) => (
              <Chip key={index} variant="flat" color="secondary">
                {alias}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {company.official_website.length > 0 && (
        <div>
          <h2 className="mb-2 text-lg font-semibold">官网地址</h2>
          <div className="flex flex-wrap gap-2">
            {company.official_website.map((site, index) => (
              <Link
                showAnchorIcon
                isExternal
                href={site}
                key={index}
                className="min-w-0 wrap-anywhere [&>svg]:shrink-0"
              >
                {site}
              </Link>
            ))}
          </div>
        </div>
      )}

      {company.primary_language.length > 0 && (
        <div>
          <h2 className="mb-4 text-lg font-semibold">主语言</h2>
          <div className="flex flex-wrap gap-2">
            {company.primary_language.map((language, index) => (
              <Chip key={index} variant="flat" color="success">
                {SUPPORTED_LANGUAGE_MAP[language]}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <FilterBar
        selectedType={selectedType}
        setSelectedType={withPageReset(setSelectedType)}
        selectedLanguage={selectedLanguage}
        setSelectedLanguage={withPageReset(setSelectedLanguage)}
        selectedPlatform={selectedPlatform}
        setSelectedPlatform={withPageReset(setSelectedPlatform)}
        sortField={sortField}
        setSortField={withPageReset(setSortField)}
        sortOrder={sortOrder}
        setSortOrder={withPageReset(setSortOrder)}
        selectedYears={selectedYears}
        setSelectedYears={withPageReset(setSelectedYears)}
        selectedMonths={selectedMonths}
        setSelectedMonths={withPageReset(setSelectedMonths)}
        minRatingCount={minRatingCount}
        // 该值经 400ms debounce 后才进入查询依赖, 包 withPageReset 会让 page
        // 先于 debounced 值变化, 多发一次用旧阈值的请求
        setMinRatingCount={setMinRatingCount}
        defaultMinRatingCount={DEFAULT_TAG_COMPANY_MIN_RATING_COUNT}
        endYear={filterEndYear}
      />

      {company.parent_brand.length > 0 && (
        <div>
          <h2 className="mb-4 text-lg font-semibold">父会社</h2>
          <div className="flex flex-wrap gap-2">
            {company.parent_brand.map((brand, index) => (
              <Chip key={index} variant="flat" color="primary">
                {brand}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {/* KunLoading 缺省占满整个主区域的高度, 会把后面的分页挤到页脚下面, 所以写 h-auto */}
      <KunListRegion>
        {loading ? (
          <KunLoading
            hint="正在获取 Galgame 中..."
            className="h-auto min-h-[50vh]"
          />
        ) : error !== null ? (
          <KunListError message={error} onRetry={() => void fetchGames()} />
        ) : (
          <div>
            <div className="grid grid-cols-2 gap-2 mx-auto mb-8 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {games.map((game) => (
                <GalgameCard key={game.id} game={game} />
              ))}
            </div>

            {!totalCount && (
              <KunNull message="暂无 Galgame, 或您未开启网站 NSFW" />
            )}
          </div>
        )}
      </KunListRegion>

      {totalCount > 24 && (
        <div className="flex justify-center">
          <KunPagination
            total={Math.ceil(totalCount / 24)}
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
