'use client'

import { useEffect, useRef, useState } from 'react'
import { useDebounce } from 'use-debounce'
import { kunFetchDelete, kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { User } from '~/components/ui/User'
import { Chip } from '~/components/ui/Chip'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { CircleOff, Pencil, Trash2 } from 'lucide-react'
import { TagDetail } from '~/types/api/tag'
import { KunLoading } from '~/components/kun/Loading'
import { KunHeader } from '~/components/kun/Header'
import { useKunPageReset } from '~/hooks/useKunPageReset'
import { GalgameCard } from '~/components/galgame/Card'
import { KunNull } from '~/components/kun/Null'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { kunLazy, kunPreloadIntentProps } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import { LazyDialogFallback } from '~/components/game/header/LazyDialogFallback'
import { KunUser } from '~/components/kun/floating-card/KunUser'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { useUserStore } from '~/store/userStore'
import { patchKunUser } from '~/store/session'
import { can } from '~/constants/permission'
import { BLOCK_TAG_CONFIRM_MIN_COUNT } from '~/constants/tag'
import { DELETED_USER_NAME } from '~/constants/user'
import { KunPagination } from '~/components/kun/Pagination'
import { FilterBar } from '~/components/galgame/FilterBar'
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
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'

// 表单连带 zod 全量 / RHF, 只有管理员用得到, 静态导入会让每位访客 (含只看到
// 登录占位的游客) 首屏多下约 110KB gz. 首次打开后保持挂载, 保留关闭动画
const EditTagModal = kunLazy(
  () => import('./EditTagModal').then((m) => m.EditTagModal),
  {
    fallback: <LazyDialogFallback hint="正在加载编辑器..." />,
    failed: kunLazyDialogFailed
  }
)

// 同样只有管理员用得到, 静态导入会让每位访客首屏多下约 2.7KB gz
const DeleteTagModal = kunLazy(
  () => import('./DeleteTagModal').then((m) => m.DeleteTagModal),
  {
    fallback: <LazyDialogFallback hint="正在加载弹窗..." />,
    failed: kunLazyDialogFailed
  }
)

// 只有屏蔽游戏较多的标签时才用得到
const BlockTagDialog = kunLazy(
  () => import('../BlockTagDialog').then((m) => m.BlockTagDialog),
  {
    fallback: <LazyDialogFallback hint="正在加载弹窗..." />,
    failed: kunLazyDialogFailed
  }
)

interface Props {
  initialTag: TagDetail
  initialGames: GalgameCard[]
  total: number
  filterEndYear: number
}

export const TagDetailContainer = ({
  initialTag,
  initialGames,
  total,
  filterEndYear
}: Props) => {
  const didSkipInitialFetch = useRef(false)
  const user = useUserStore((state) => state.user)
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

  const [tag, setTag] = useState(initialTag)
  const [games, setGames] = useState<GalgameCard[]>(initialGames)
  const [totalCount, setTotalCount] = useState(total)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latestFetchRequestIdRef = useRef(0)
  const [updatingBlockedTag, setUpdatingBlockedTag] = useState(false)
  const { isOpen, onOpen, onClose } = useDisclosure()
  const [hasOpenedEdit, setHasOpenedEdit] = useState(false)
  const {
    isOpen: isDeleteOpen,
    onOpen: onOpenDelete,
    onClose: onCloseDelete
  } = useDisclosure()
  const [hasOpenedDelete, setHasOpenedDelete] = useState(false)
  const {
    isOpen: isBlockConfirmOpen,
    onOpen: onOpenBlockConfirm,
    onClose: onCloseBlockConfirm
  } = useDisclosure()
  const [hasOpenedBlockConfirm, setHasOpenedBlockConfirm] = useState(false)
  const isBlocked = user.blockedTagIds.includes(tag.id)
  const needsBlockConfirm =
    !!user.uid && !isBlocked && tag.count >= BLOCK_TAG_CONFIRM_MIN_COUNT
  const withPageReset = useKunPageReset(setPage)

  const fetchGames = async () => {
    const requestId = latestFetchRequestIdRef.current + 1
    latestFetchRequestIdRef.current = requestId

    setLoading(true)
    setError(null)

    try {
      const response = await kunFetchGet('/tag/galgame', {
        tagId: tag.id,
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

  const handleToggleBlockedTag = async () => {
    if (!user.uid || updatingBlockedTag) {
      return
    }

    setUpdatingBlockedTag(true)
    try {
      const response = isBlocked
        ? await kunFetchDelete('/user/setting/blocked-tag', { tagId: tag.id })
        : await kunFetchPost('/user/setting/blocked-tag', { tagId: tag.id })

      if (typeof response === 'string') {
        toast.error(response)
        return
      }

      patchKunUser({ blockedTagIds: response.blockedTagIds })

      if (isBlocked) {
        toast.success(`已取消屏蔽标签「${tag.name}」`)
        await fetchGames()
      } else {
        setGames([])
        setTotalCount(0)
        setError(null)
        onCloseBlockConfirm()
        toast.success(`已屏蔽标签「${tag.name}」`)
      }
    } finally {
      setUpdatingBlockedTag(false)
    }
  }

  const createdDescription = (
    <>
      创建于 <KunTimeAgo date={tag.created} />
    </>
  )

  return (
    <div className="w-full my-4 space-y-6">
      <KunHeader
        name={tag.name}
        description={tag.introduction}
        headerEndContent={
          <Chip size="lg" color="primary">
            {tag.count} 个 Galgame
          </Chip>
        }
        endContent={
          <div className="flex justify-between">
            {tag.user ? (
              <KunUser
                user={tag.user}
                userProps={{
                  name: tag.user.name,
                  description: createdDescription,
                  avatarProps: {
                    src: tag.user.avatar
                  }
                }}
              />
            ) : (
              <User name={DELETED_USER_NAME} description={createdDescription} />
            )}

            <div className="flex items-center gap-2">
              <KunButton
                variant="flat"
                color={isBlocked ? 'default' : 'danger'}
                isPending={updatingBlockedTag}
                onPress={() => {
                  if (needsBlockConfirm) {
                    setHasOpenedBlockConfirm(true)
                    onOpenBlockConfirm()
                    return
                  }
                  void handleToggleBlockedTag()
                }}
                {...(needsBlockConfirm
                  ? kunPreloadIntentProps(BlockTagDialog)
                  : {})}
                startContent={<CircleOff />}
              >
                {isBlocked ? '取消屏蔽' : '屏蔽该标签'}
              </KunButton>
              {hasOpenedBlockConfirm && (
                <BlockTagDialog
                  tag={tag}
                  isOpen={isBlockConfirmOpen}
                  onClose={onCloseBlockConfirm}
                  onConfirm={() => void handleToggleBlockedTag()}
                  isPending={updatingBlockedTag}
                />
              )}

              {can(user, 'tag.manage') && (
                <KunButton
                  variant="flat"
                  color="danger"
                  onPress={() => {
                    setHasOpenedDelete(true)
                    onOpenDelete()
                  }}
                  {...kunPreloadIntentProps(DeleteTagModal)}
                  startContent={<Trash2 />}
                >
                  删除该标签
                </KunButton>
              )}
              {hasOpenedDelete && (
                <DeleteTagModal
                  tag={tag}
                  isOpen={isDeleteOpen}
                  onClose={onCloseDelete}
                />
              )}

              {can(user, 'tag.manage') && (
                <KunButton
                  variant="flat"
                  color="primary"
                  onPress={() => {
                    setHasOpenedEdit(true)
                    onOpen()
                  }}
                  {...kunPreloadIntentProps(EditTagModal)}
                  startContent={<Pencil />}
                >
                  编辑该标签
                </KunButton>
              )}
              {hasOpenedEdit && (
                <EditTagModal
                  tag={tag}
                  isOpen={isOpen}
                  onClose={onClose}
                  onSuccess={(newTag) => {
                    setTag(newTag)
                    onClose()
                  }}
                />
              )}
            </div>
          </div>
        }
      />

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

      {tag.alias.length > 0 && (
        <div>
          <h2 className="mb-4 text-lg font-semibold">别名</h2>
          <div className="flex flex-wrap gap-2">
            {tag.alias.map((alias, index) => (
              <Chip key={index} variant="flat" color="secondary">
                {alias}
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
            <div className="grid grid-cols-2 gap-2 mx-auto sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {games.map((pa) => (
                <GalgameCard key={pa.id} game={pa} />
              ))}
            </div>

            {!totalCount && (
              <KunNull
                message={
                  isBlocked
                    ? '您已屏蔽该标签, 关联游戏不会在公开列表中显示'
                    : '这个标签暂无 Galgame 使用'
                }
              />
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
