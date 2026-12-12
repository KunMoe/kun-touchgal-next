'use client'

import { kunFetchGet } from '~/utils/kunFetch'
import { KunLoading } from '~/components/kun/Loading'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { KunPagination } from '~/components/kun/Pagination'
import { useKunPagedList } from '~/hooks/useKunPagedList'
import { useUserStore } from '~/store/userStore'
import { pointLedgerReasonLabel } from '~/constants/points'
import { formatDate } from '~/utils/time'
import { cn } from '~/utils/cn'
import {
  POINT_LEDGER_PAGE_SIZE,
  formatPointDelta,
  formatPointNumber,
  pointLedgerPageCount
} from './pointLedgerFormat'
import type { KunApiOut } from '~/types/api/contract'
import type { PointDeltaTone } from './pointLedgerFormat'

// 收支明细弹窗的正文, 只经 UserDropdown.tsx 的 import() 加载 (分页列表一族不进顶栏的懒块, 见那边的注释)。
// 弹窗关着时不渲染子树, 每次打开都是新的列表, 从第 1 页取起

type PointLedgerEntry = KunApiOut<
  'GET',
  '/user/moemoepoint/ledger'
>['entries'][number]

interface PointLedgerQuery {
  page: number
  limit: number
}

const TONE_CLASS: Record<PointDeltaTone, string> = {
  gain: 'text-success-700 dark:text-success',
  loss: 'text-danger-600 dark:text-danger-500',
  zero: 'text-default-500'
}

const fetchPointLedgerPage = async (query: PointLedgerQuery) => {
  const res = await kunFetchGet('/user/moemoepoint/ledger', {
    page: query.page,
    limit: query.limit
  })
  return typeof res === 'string'
    ? res
    : { items: res.entries, total: res.total }
}

const PointLedgerRow = ({ entry }: { entry: PointLedgerEntry }) => {
  const amount = formatPointDelta(entry.delta)
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0 space-y-0.5">
        <p className="text-sm text-foreground">
          {pointLedgerReasonLabel(entry.reason)}
        </p>
        <time
          dateTime={entry.created}
          className="block text-xs tabular-nums text-default-500"
        >
          {formatDate(entry.created, { isShowYear: true, isPrecise: true })}
        </time>
      </div>
      <span
        className={cn(
          'shrink-0 text-right font-semibold tabular-nums',
          TONE_CLASS[amount.tone]
        )}
      >
        {amount.text}
      </span>
    </li>
  )
}

export const PointLedger = () => {
  // 余额取顶栏的会话镜像, 与菜单里那一栏是同一个数。逐行不显示余额: 镜像可能比流水晚一步
  const balance = useUserStore((state) => state.user.moemoepoint)
  const list = useKunPagedList<PointLedgerEntry, PointLedgerQuery>({
    query: { page: 1, limit: POINT_LEDGER_PAGE_SIZE },
    getId: (entry) => entry.id,
    fetchPage: fetchPointLedgerPage
  })
  const loading = list.status === 'loading'
  const pageCount = pointLedgerPageCount(list.total)

  return (
    <div className="space-y-2">
      <p className="text-sm text-default-500">
        当前余额{' '}
        <span className="text-base font-semibold tabular-nums text-foreground">
          {formatPointNumber(balance)}
        </span>{' '}
        萌萌点
      </p>

      {/* 只装列表区 (见 KunListRegion): 余额与分页放在外面 */}
      <KunListRegion>
        {loading ? (
          <KunLoading hint="正在获取收支明细..." className="py-12" />
        ) : list.status === 'error' ? (
          // 没读到不是「没有」: 不落到下面的空态
          <KunListError
            message={list.error ?? ''}
            onRetry={() => list.refresh()}
          />
        ) : list.items.length ? (
          <ul className="divide-y divide-default-200">
            {list.items.map((entry) => (
              <PointLedgerRow key={entry.id} entry={entry} />
            ))}
          </ul>
        ) : (
          <p className="py-12 text-center text-default-500">还没有收支记录</p>
        )}
      </KunListRegion>

      {pageCount > 1 && (
        <div className="flex justify-center">
          {/* 列表在弹窗里滚动, 翻页不滚动窗口 */}
          <KunPagination
            total={pageCount}
            page={list.query.page}
            onPageChange={list.setPage}
            isLoading={loading}
            disableScrollToTop
          />
        </div>
      )}
    </div>
  )
}
