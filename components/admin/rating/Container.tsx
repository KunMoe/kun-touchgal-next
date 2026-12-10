'use client'

import { Chip } from '~/components/ui/Chip'
import { Input } from '~/components/ui/Input'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { kunFetchDelete, kunFetchGet } from '~/utils/kunFetch'
import type { KunApiQuery } from '~/types/api/contract'
import { kunDescribeBatchShortfall } from '~/utils/list/kunChunkedBatch'
import { ADMIN_RATING_DELETE_LIMIT } from '~/constants/admin'
import { KunCardSkeleton } from '~/components/kun/CardSkeleton'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { useKunChunkedBatch } from '~/hooks/useKunChunkedBatch'
import { useKunPagedList } from '~/hooks/useKunPagedList'
import { AdminUserFilter } from '../AdminUserFilter'
import { RatingCard } from './Card'
import { useDebounce } from 'use-debounce'
import { KunPagination } from '~/components/kun/Pagination'
import type { AdminRating } from '~/types/api/admin'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import { KunSelect } from '~/components/ui/Select'
import type { KunSelectOption } from '~/components/ui/Select'

type AdminRatingSearchType = 'content' | 'user'

const searchTypeOptions: Array<
  KunSelectOption<AdminRatingSearchType> & { placeholder: string }
> = [
  { value: 'content', label: '评价内容', placeholder: '输入评价内容搜索评价' },
  { value: 'user', label: '用户名', placeholder: '输入用户名搜索...' }
]

const pageSizeOptions: KunSelectOption<number>[] = [30, 50, 100, 500].map(
  (value) => ({ value, label: String(value) })
)

interface RatingQuery {
  page: number
  limit: number
  searchType: AdminRatingSearchType
  search: string
  userId: number | null
}

const fetchRatingPage = async (query: RatingQuery) => {
  const params: KunApiQuery<'GET', '/admin/rating'> = {
    page: query.page,
    limit: query.limit,
    searchType: query.searchType
  }
  if (query.searchType === 'content' && query.search) {
    params.search = query.search
  }
  if (query.searchType === 'user' && query.userId) {
    params.userId = query.userId
  }
  const response = await kunFetchGet('/admin/rating', params)
  return typeof response === 'string'
    ? response
    : { items: response.ratings, total: response.total }
}

interface Props {
  initialRatings: AdminRating[]
  initialTotal: number
}

export const Rating = ({ initialRatings, initialTotal }: Props) => {
  const list = useKunPagedList<AdminRating, RatingQuery>({
    query: {
      page: 1,
      limit: 30,
      searchType: 'content',
      search: '',
      userId: null
    },
    initial: { items: initialRatings, total: initialTotal },
    getId: (rating) => rating.id,
    clamp: 'toLastPage',
    afterRemove: 'refillIfNext',
    fetchPage: fetchRatingPage
  })
  const { query, selection, setQuery } = list
  const loading = list.status === 'loading'

  const [contentQuery, setContentQuery] = useState('')
  const [debouncedContent] = useDebounce(contentQuery, 500)

  const {
    isOpen: isOpenDelete,
    onOpen: onOpenDelete,
    onClose: onCloseDelete
  } = useDisclosure()
  const batch = useKunChunkedBatch({
    // 分块大小必须不超过后端单次删除上限, 否则整块被校验拒绝
    chunkSize: ADMIN_RATING_DELETE_LIMIT,
    send: async (chunk) => {
      const res = await kunFetchDelete('/admin/rating', {
        ratingIds: chunk.join(',')
      })
      return typeof res === 'string' ? res : chunk.length
    }
  })

  useEffect(() => {
    setQuery({ search: debouncedContent })
  }, [setQuery, debouncedContent])

  const handleSearchTypeChange = (searchType: AdminRatingSearchType) => {
    setContentQuery('')
    setQuery({ searchType, search: '', userId: null })
  }

  const handleBatchDelete = async () => {
    const ids = [...selection.ids]
    if (!ids.length) {
      return
    }

    const result = await batch.run(ids)
    const unfinished = [...result.failed, ...result.notRun]
    if (unfinished.length) {
      selection.replace(unfinished)
      toast.error(kunDescribeBatchShortfall(result, '删除'))
    } else {
      onCloseDelete()
      selection.clear()
      toast.success(`已删除 ${result.succeeded} 条评价`)
    }
    list.refresh()
  }

  const currentPlaceholder =
    searchTypeOptions.find((option) => option.value === query.searchType)
      ?.placeholder ?? ''

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">评价管理</h1>

      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row xl:flex-1">
          <KunSelect
            aria-label="搜索类型"
            className="w-full sm:max-w-40"
            options={searchTypeOptions}
            value={query.searchType}
            onValueChange={handleSearchTypeChange}
          />

          {query.searchType === 'user' ? (
            <AdminUserFilter
              placeholder={currentPlaceholder}
              onChange={(userId) => setQuery({ userId })}
            />
          ) : (
            <Input
              fullWidth
              isClearable
              maxLength={300}
              placeholder={currentPlaceholder}
              startContent={<Search className="text-default-300" size={20} />}
              value={contentQuery}
              onValueChange={setContentQuery}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selection.ids.size ? (
            <Chip color="primary" variant="flat">
              {`已选择 ${selection.ids.size} 条`}
            </Chip>
          ) : null}
          <KunButton
            variant="flat"
            onPress={selection.togglePage}
            isDisabled={!list.items.length || loading}
          >
            {selection.isPageSelected ? '取消全选' : '全选当前页'}
          </KunButton>
          <KunButton
            variant="light"
            onPress={selection.clear}
            isDisabled={!selection.ids.size || loading}
          >
            清空选择
          </KunButton>
          <KunButton
            color="danger"
            onPress={onOpenDelete}
            isDisabled={!selection.ids.size || loading}
          >
            批量删除
          </KunButton>
        </div>
      </div>

      <KunListRegion className="space-y-4">
        {loading ? (
          <KunCardSkeleton count={3} />
        ) : list.status === 'error' ? (
          <KunListError
            message={list.error ?? ''}
            onRetry={() => list.refresh()}
          />
        ) : list.items.length ? (
          <>
            {list.items.map((rating) => (
              <RatingCard
                key={rating.id}
                rating={rating}
                isSelected={selection.ids.has(rating.id)}
                isSelectionDisabled={batch.isRunning}
                onSelectionChange={(isSelected) =>
                  selection.toggle(rating.id, isSelected)
                }
                // 单条编辑后就地更新该卡片, 不整表刷新
                onUpdated={(updated) => list.patchLocal(updated.id, updated)}
                onDeleted={(ratingId) => list.removeLocal([ratingId])}
              />
            ))}
          </>
        ) : (
          <div className="space-y-1 py-12 text-center">
            <p className="text-default-600">暂无评价</p>
            <p className="text-sm text-default-500">
              没有找到符合条件的评价, 可调整筛选或搜索条件重试
            </p>
          </div>
        )}
      </KunListRegion>

      <div className="flex justify-center">
        <KunPagination
          total={Math.ceil(list.total / query.limit)}
          page={query.page}
          onPageChange={list.setPage}
          isLoading={loading}
        />
      </div>

      <div className="flex items-center justify-center gap-2 text-sm text-default-500">
        <span>每页显示</span>
        <KunSelect
          aria-label="每页显示数量"
          size="sm"
          className="w-20"
          options={pageSizeOptions}
          value={query.limit}
          onValueChange={(limit) => setQuery({ limit })}
        />
        <span>条，共 {list.total} 条</span>
      </div>

      {/* 批量进行中不可关闭: 关掉弹窗不会停下循环 (P22-01), 要停用「停止剩余」 */}
      <Modal
        isOpen={isOpenDelete}
        onClose={onCloseDelete}
        placement="center"
        isDismissable={!batch.isRunning}
        isKeyboardDismissDisabled={batch.isRunning}
        hideCloseButton={batch.isRunning}
      >
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">
            批量删除评价
          </ModalHeader>
          <ModalBody>
            <p>
              您确定要删除已选择的 {selection.ids.size} 条评价吗? 该操作不可撤销
            </p>
          </ModalBody>
          <ModalFooter>
            {batch.isRunning ? (
              <KunButton
                variant="light"
                onPress={batch.stop}
                isDisabled={batch.isStopping}
              >
                停止剩余
              </KunButton>
            ) : (
              <KunButton variant="light" onPress={onCloseDelete}>
                取消
              </KunButton>
            )}
            <KunButton
              color="danger"
              onPress={handleBatchDelete}
              isPending={batch.isRunning}
            >
              {batch.progress
                ? `删除中 ${batch.progress.sent} / ${batch.progress.total}`
                : '删除'}
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  )
}
