'use client'

import { Tab, Tabs } from '~/components/ui/Tabs'
import { Chip } from '~/components/ui/Chip'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { Textarea } from '~/components/ui/Textarea'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { errorReporter } from '~/utils/kunErrorHandler'
import { KunCardSkeleton } from '~/components/kun/CardSkeleton'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { useKunPagedList } from '~/hooks/useKunPagedList'
import { ReportCard } from './ReportCard'
import { KunPagination } from '~/components/kun/Pagination'
import type { AdminReport, AdminReportTargetType } from '~/types/api/admin'
import { KunButton } from '~/components/ui/Button'
import { KunSelect } from '~/components/ui/Select'
import type { KunSelectOption } from '~/components/ui/Select'

type ReportTab = 'pending' | 'handled'

const pageSizeOptions: KunSelectOption<number>[] = [30, 50, 100].map(
  (value) => ({ value, label: String(value) })
)

interface ReportQuery {
  page: number
  limit: number
  tab: ReportTab
  targetType: AdminReportTargetType
}

const fetchReportPage = async (query: ReportQuery) => {
  const response = await kunFetchGet('/admin/report', {
    page: query.page,
    limit: query.limit,
    tab: query.tab,
    targetType: query.targetType
  })
  return typeof response === 'string'
    ? response
    : { items: response.reports, total: response.total }
}

interface Props {
  initialReports: AdminReport[]
  total: number
  title: string
  targetType: AdminReportTargetType
}

export const Report = ({ initialReports, total, title, targetType }: Props) => {
  const list = useKunPagedList<AdminReport, ReportQuery>({
    query: { page: 1, limit: 30, tab: 'pending', targetType },
    initial: { items: initialReports, total },
    getId: (report) => report.id,
    clamp: 'toLastPage',
    // 同目标的其他举报会被服务端一并处理, 它们可分布在任意页: 本地递减只是即时反馈,
    // 无条件静默补齐以服务端为准 (顺带补上前移的行)
    afterRemove: 'alwaysRefill',
    // 翻页 / 切 tab 后不可见的、已处理的举报绝不能留作批量操作目标
    isSelectable: (report) => report.status === 0,
    fetchPage: fetchReportPage
  })
  const { query, selection } = list
  const loading = list.status === 'loading'

  const {
    isOpen: isOpenBatch,
    onOpen: onOpenBatch,
    onClose: onCloseBatch
  } = useDisclosure()
  const [batchAction, setBatchAction] = useState<'delete' | 'reject'>('delete')
  const [batchContent, setBatchContent] = useState('')
  const [batching, setBatching] = useState(false)

  // 处理成功后在本地移除该举报与本页里同目标的其他举报 (服务端会一并处理它们)
  const handleReportsHandled = (handled: AdminReport) => {
    const targetId =
      handled.targetType === 'comment'
        ? handled.comment?.id
        : handled.rating?.id
    const isRelated = (report: AdminReport) => {
      if (report.id === handled.id) {
        return true
      }
      if (!targetId || report.targetType !== handled.targetType) {
        return false
      }
      const reportTargetId =
        handled.targetType === 'comment'
          ? report.comment?.id
          : report.rating?.id
      return reportTargetId === targetId
    }
    list.removeLocal(list.items.filter(isRelated).map((report) => report.id))
  }

  const hasSelectableReport = list.items.some((report) => report.status === 0)

  const handleOpenBatch = (action: 'delete' | 'reject') => {
    setBatchAction(action)
    setBatchContent('')
    onOpenBatch()
  }

  const handleBatch = async () => {
    const reportIds = [...selection.ids]
    if (!reportIds.length) {
      return
    }
    setBatching(true)
    try {
      const res = await kunFetchPost('/admin/report/handle/batch', {
        reportIds,
        action: batchAction,
        content: batchContent.trim()
      })
      if (typeof res === 'string') {
        toast.error(res)
        return
      }
      const verb = batchAction === 'reject' ? '驳回' : '删除内容并处理'
      const skippedNote = res.skipped ? `, ${res.skipped} 条已被连带处理` : ''
      if (res.failedIds.length) {
        selection.replace(res.failedIds)
        toast.error(
          `已${verb} ${res.success} 条举报, ${res.failedIds.length} 条失败${skippedNote}, 已保留失败项选中可重试`
        )
      } else {
        onCloseBatch()
        setBatchContent('')
        selection.clear()
        toast.success(`已${verb} ${res.success} 条举报${skippedNote}`)
      }
      list.refresh()
    } catch (error) {
      errorReporter(error)
    } finally {
      setBatching(false)
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{title}</h1>
      <Tabs
        aria-label="处理状态"
        selectedKey={query.tab}
        onSelectionChange={(key) =>
          list.setQuery({ tab: key.toString() as ReportTab })
        }
      >
        <Tab key="pending" title="未处理" />
        <Tab key="handled" title="已处理" />
      </Tabs>

      {query.tab === 'pending' ? (
        <div className="flex flex-wrap items-center gap-2">
          {selection.ids.size ? (
            <Chip color="primary" variant="flat">
              {`已选择 ${selection.ids.size} 条`}
            </Chip>
          ) : null}
          <KunButton
            variant="flat"
            onPress={selection.togglePage}
            isDisabled={!hasSelectableReport || loading || batching}
          >
            {selection.isPageSelected ? '取消全选' : '全选当前页'}
          </KunButton>
          <KunButton
            variant="light"
            onPress={selection.clear}
            isDisabled={!selection.ids.size || loading || batching}
          >
            清空选择
          </KunButton>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <KunButton
              color="danger"
              variant="flat"
              onPress={() => handleOpenBatch('delete')}
              isDisabled={!selection.ids.size || loading || batching}
            >
              批量删除内容
            </KunButton>
            <KunButton
              color="warning"
              variant="flat"
              onPress={() => handleOpenBatch('reject')}
              isDisabled={!selection.ids.size || loading || batching}
            >
              批量驳回举报
            </KunButton>
          </div>
        </div>
      ) : null}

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
            {list.items.map((report) => (
              <ReportCard
                key={report.id}
                report={report}
                isSelected={selection.ids.has(report.id)}
                isSelectionDisabled={batching}
                onSelectionChange={(isSelected) =>
                  selection.toggle(report.id, isSelected)
                }
                onHandled={handleReportsHandled}
              />
            ))}
          </>
        ) : (
          <div className="space-y-1 py-12 text-center">
            <p className="text-default-600">
              {query.tab === 'pending' ? '暂无未处理举报' : '暂无已处理举报'}
            </p>
            <p className="text-sm text-default-500">
              {query.tab === 'pending'
                ? '新举报会在这里排队, 当前无需处理'
                : '处理过的举报会归档在这里, 可切换到「未处理」查看待办'}
            </p>
          </div>
        )}
      </KunListRegion>

      <div className="flex justify-center">
        <KunPagination
          total={Math.max(1, Math.ceil(list.total / query.limit))}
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
          onValueChange={(limit) => list.setQuery({ limit })}
        />
        <span>条，共 {list.total} 条</span>
      </div>

      {/* 批量进行中不可关闭: 中途切走的话, 结束时会清掉或换掉在别处新勾选的项 */}
      <Modal
        isOpen={isOpenBatch}
        onClose={onCloseBatch}
        placement="center"
        scrollBehavior="inside"
        isDismissable={!batching}
        isKeyboardDismissDisabled={batching}
        hideCloseButton={batching}
      >
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">
            {batchAction === 'reject'
              ? '批量驳回举报'
              : '批量删除内容并处理举报'}
          </ModalHeader>
          <ModalBody className="gap-4">
            <Textarea
              value={batchContent}
              label="反馈回复内容 (可选)"
              onChange={(e) => setBatchContent(e.target.value)}
              placeholder={
                batchAction === 'reject'
                  ? '留空将使用默认回复：已驳回'
                  : '留空将使用默认回复：已处理'
              }
              minRows={3}
              maxRows={8}
            />
            <p className="text-sm text-default-500">
              将{batchAction === 'reject' ? '驳回' : '删除内容并处理'}选中的{' '}
              {selection.ids.size} 条举报, 回复内容对每条举报生效,
              并自动处理同一目标的其他待处理举报
            </p>
          </ModalBody>
          <ModalFooter>
            <KunButton
              variant="light"
              onPress={() => {
                setBatchContent('')
                onCloseBatch()
              }}
              isDisabled={batching}
            >
              取消
            </KunButton>
            <KunButton
              color={batchAction === 'reject' ? 'warning' : 'danger'}
              onPress={handleBatch}
              isPending={batching}
            >
              {batchAction === 'reject' ? '确认批量驳回' : '确认批量删除'}
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  )
}
