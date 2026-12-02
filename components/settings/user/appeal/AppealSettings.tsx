'use client'

import { useEffect, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { Card, CardBody, CardHeader } from '@heroui/card'
import { Select, SelectItem } from '@heroui/select'
import toast from 'react-hot-toast'
import { kunFetchGet } from '~/utils/kunFetch'
import { KunLoading } from '~/components/kun/Loading'
import { KunListError } from '~/components/kun/ListError'
import { KunPagination } from '~/components/kun/Pagination'
import { useKunPagedList } from '~/hooks/useKunPagedList'
import { AppealCard, stateChipMap } from './AppealCard'
import type { UserAppealItem, UserAppealState } from '~/types/api/appeal'

type StateFilter = UserAppealState | 'all'

interface AppealQuery {
  page: number
  limit: number
  state: StateFilter
}

const APPEAL_PAGE_LIMIT = 10

const stateFilterOptions = [
  { key: 'all', label: '全部' },
  ...Object.entries(stateChipMap).map(([key, { label }]) => ({ key, label }))
]

// 通知等入口用 ?state= 指定筛选 (见 APPEAL_APPROVED_LINK); 不带或取值无效时只显示可申诉内容
const getUrlState = (searchParams: URLSearchParams): StateFilter => {
  const value = searchParams.get('state')
  return stateFilterOptions.some((option) => option.key === value)
    ? (value as StateFilter)
    : 'appealable'
}

const fetchAppealPage = async (query: AppealQuery) => {
  const response = await kunFetchGet<
    KunResponse<{ appeals: UserAppealItem[]; total: number }>
  >('/user/appeal', {
    page: query.page,
    limit: query.limit,
    state: query.state
  })
  return typeof response === 'string'
    ? response
    : { items: response.appeals, total: response.total }
}

export const AppealSettings = () => {
  const searchParams = useSearchParams()
  const list = useKunPagedList<UserAppealItem, AppealQuery>({
    query: {
      page: 1,
      limit: APPEAL_PAGE_LIMIT,
      state: getUrlState(searchParams)
    },
    getId: (item) => item.taskId,
    // 筛选下条目会离开列表 (提交申诉后不再是可申诉): 当前页因此越界时退回最后一页
    clamp: 'toLastPage',
    fetchPage: fetchAppealPage,
    onFailure: (message) => toast.error(message)
  })
  const loading = list.status === 'loading'
  const { state } = list.query
  const headingRef = useRef<HTMLHeadingElement>(null)

  // 失败块里的「重试」随失败块一起收起: 先把焦点交给常驻的标题, 免得焦点掉回 body
  const retry = () => {
    headingRef.current?.focus()
    list.refresh()
  }

  // 已在本页时再点这类链接, 筛选也跟着链接走: 带 ?state= 的切到对应状态, 不带的回到可申诉。
  // 筛选没变时 setQuery 是空操作, 页码由 setPage 回到第 1 页
  useEffect(() => {
    list.setQuery({ state: getUrlState(searchParams) })
    list.setPage(1)
  }, [searchParams])

  return (
    <Card className="w-full overflow-hidden rounded-[22px] border border-default-200/60 bg-background text-sm shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]">
      <CardHeader className="flex-col items-start gap-1 px-5 pb-0 pt-5">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-semibold text-foreground"
        >
          内容申诉
        </h2>
        <p className="max-w-2xl leading-6 text-default-500">
          未通过内容审核而被隐藏的评论、评价与资源会显示在这里。您可以修改内容后提交申诉，由管理员人工复核；申诉通过后内容将恢复展示，申诉被拒绝后内容将被删除。
        </p>
      </CardHeader>
      <CardBody className="space-y-4 overflow-visible px-5 py-4">
        <Select
          aria-label="申诉状态筛选"
          className="w-full sm:max-w-40"
          selectedKeys={[state]}
          onChange={(event) => {
            if (!event.target.value) {
              return
            }
            list.setQuery({ state: event.target.value as StateFilter })
          }}
        >
          {stateFilterOptions.map((option) => (
            <SelectItem key={option.key}>{option.label}</SelectItem>
          ))}
        </Select>

        {loading ? (
          <KunLoading hint="正在获取申诉记录..." />
        ) : list.status === 'error' ? (
          // 没读到不是「没有」: 不落到下面的空态
          <KunListError message={list.error ?? ''} onRetry={retry} />
        ) : list.items.length ? (
          list.items.map((item) => (
            <AppealCard
              key={item.taskId}
              item={item}
              onRefresh={() => list.refresh()}
            />
          ))
        ) : (
          <div className="space-y-1 py-12 text-center text-default-500">
            <p>
              {state === 'all'
                ? '暂无被拒的内容'
                : `暂无${stateChipMap[state].label}的内容`}
            </p>
            {state === 'appealable' && (
              <p className="text-sm text-default-400">
                已提交的申诉可切换上方的状态筛选查看
              </p>
            )}
          </div>
        )}

        {list.total > APPEAL_PAGE_LIMIT && (
          <div className="flex justify-center">
            <KunPagination
              total={Math.max(1, Math.ceil(list.total / APPEAL_PAGE_LIMIT))}
              page={list.query.page}
              onPageChange={list.setPage}
              isLoading={loading}
            />
          </div>
        )}
      </CardBody>
    </Card>
  )
}
