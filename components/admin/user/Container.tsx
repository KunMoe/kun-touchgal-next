'use client'

import {
  Input,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow
} from '@heroui/react'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { RenderCell } from './RenderCell'
import { kunFetchGet } from '~/utils/kunFetch'
import { errorReporter } from '~/utils/kunErrorHandler'
import { kunShouldBackfillDeletedRow } from '~/utils/pagination'
import { KunTableSkeleton } from '~/components/kun/TableSkeleton'
import { useMounted } from '~/hooks/useMounted'
import { useDebounce } from 'use-debounce'
import { KunPagination } from '~/components/kun/Pagination'
import { KunSelect } from '~/components/ui/Select'
import type { AdminUser } from '~/types/api/admin'
import type { KunSelectOption } from '~/components/ui/Select'
import toast from 'react-hot-toast'

type AdminUserSearchType = 'name' | 'email' | 'id'

const columns = [
  { name: '用户', uid: 'user' },
  { name: '角色', uid: 'role' },
  { name: '状态', uid: 'status' },
  { name: '操作', uid: 'actions' }
]

const searchTypeOptions: Array<
  KunSelectOption<AdminUserSearchType> & { placeholder: string }
> = [
  { value: 'name', label: '用户名', placeholder: '搜索用户名...' },
  { value: 'email', label: '邮箱', placeholder: '搜索邮箱...' },
  { value: 'id', label: '用户 ID', placeholder: '搜索用户 ID...' }
]

const pageSizeOptions: KunSelectOption<number>[] = [30, 50, 100, 500].map(
  (value) => ({ value, label: String(value) })
)

const hiddenLabelClassNames = { label: 'sr-only' }

interface Props {
  initialUsers: AdminUser[]
  initialTotal: number
}

export const User = ({ initialUsers, initialTotal }: Props) => {
  const [users, setUsers] = useState<AdminUser[]>(initialUsers)
  const [total, setTotal] = useState(initialTotal)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(30)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchType, setSearchType] = useState<AdminUserSearchType>('name')
  const [debouncedQuery] = useDebounce(searchQuery, 500)
  const isMounted = useMounted()

  const [loading, setLoading] = useState(false)
  // 页码钳制帧列表已清空而 refetch 尚未发起, 渲染层以骨架屏遮住误导空态
  const [clampRefetchPending, setClampRefetchPending] = useState(false)
  const latestFetchRequestIdRef = useRef(0)
  // 本渲染时刻的请求序号; 删行后补齐前比对, 若期间有过新请求 (翻页/筛选变更)
  // 则闭包参数已过期, 跳过静默补齐让用户请求的响应落地
  const renderFetchRequestId = latestFetchRequestIdRef.current

  const fetchData = async ({ silent = false } = {}) => {
    const requestId = latestFetchRequestIdRef.current + 1
    latestFetchRequestIdRef.current = requestId
    if (!silent) {
      setLoading(true)
      setClampRefetchPending(false)
    }
    try {
      const response = await kunFetchGet<
        KunResponse<{
          users: AdminUser[]
          total: number
        }>
      >('/admin/user', {
        page,
        limit,
        search: debouncedQuery,
        searchType
      })
      if (requestId !== latestFetchRequestIdRef.current) {
        return
      }
      if (typeof response === 'string') {
        // 静默补齐失败不提示: 刚展示过操作成功的 toast, 紧跟报错只会误导
        if (!silent) {
          toast.error(response)
        }
        return
      }

      const totalPage = Math.max(1, Math.ceil(response.total / limit))
      if (page > totalPage) {
        setPage(totalPage)
        setClampRefetchPending(true)
      }

      setUsers(response.users)
      setTotal(response.total)
    } catch (error) {
      if (silent || requestId !== latestFetchRequestIdRef.current) {
        return
      }
      errorReporter(error)
    } finally {
      if (requestId === latestFetchRequestIdRef.current) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    if (!isMounted) {
      return
    }
    fetchData()
  }, [page, limit, debouncedQuery, searchType])

  const handleSearch = (value: string) => {
    setSearchQuery(value)
    setPage(1)
  }

  const handleSearchTypeChange = (value: AdminUserSearchType) => {
    setSearchType(value)
    setPage(1)
  }

  // 单条编辑后就地更新该行, 不整表刷新
  const handleUserUpdated = (updated: AdminUser) => {
    setUsers((prev) =>
      prev.map((user) =>
        user.id === updated.id ? { ...user, ...updated } : user
      )
    )
  }

  // 单条删除后只移除该行; 当前页被抽空且不在第一页时回退页码走正常 refetch
  const handleUserDeleted = (uid: number) => {
    if (users.length === 1 && page > 1) {
      setPage(page - 1)
      return
    }
    setUsers((prev) => prev.filter((user) => user.id !== uid))
    setTotal((prev) => Math.max(0, prev - 1))
    if (
      kunShouldBackfillDeletedRow(total, page, limit) &&
      latestFetchRequestIdRef.current === renderFetchRequestId
    ) {
      fetchData({ silent: true })
    }
  }

  const currentPlaceholder =
    searchTypeOptions.find((option) => option.value === searchType)
      ?.placeholder ?? '搜索用户名...'

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">用户管理</h1>

      <div className="flex flex-col gap-3 sm:flex-row">
        <KunSelect
          label="搜索类型"
          labelPlacement="outside-left"
          classNames={hiddenLabelClassNames}
          id="admin-user-search-type"
          className="w-full sm:max-w-40"
          options={searchTypeOptions}
          value={searchType}
          onValueChange={handleSearchTypeChange}
        />

        <Input
          fullWidth
          isClearable
          maxLength={300}
          placeholder={currentPlaceholder}
          startContent={<Search className="text-default-300" size={20} />}
          value={searchQuery}
          onValueChange={handleSearch}
        />
      </div>

      {loading || clampRefetchPending ? (
        <KunTableSkeleton />
      ) : (
        <Table
          aria-label="用户管理"
          bottomContent={
            <div className="flex justify-center w-full">
              <KunPagination
                page={page}
                total={Math.ceil(total / limit)}
                onPageChange={setPage}
                isLoading={loading}
              />
            </div>
          }
        >
          <TableHeader columns={columns}>
            {(column) => (
              <TableColumn key={column.uid}>{column.name}</TableColumn>
            )}
          </TableHeader>
          <TableBody items={users}>
            {(item) => (
              <TableRow key={item.id}>
                {(columnKey) => (
                  <TableCell>
                    {RenderCell(item, columnKey.toString(), {
                      onUpdated: handleUserUpdated,
                      onDeleted: handleUserDeleted
                    })}
                  </TableCell>
                )}
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}

      <div className="flex items-center justify-center gap-2 text-sm text-default-500">
        <span>每页显示</span>
        <KunSelect
          label="每页显示数量"
          labelPlacement="outside-left"
          classNames={hiddenLabelClassNames}
          id="admin-user-page-size"
          size="sm"
          className="w-20"
          options={pageSizeOptions}
          value={limit}
          onValueChange={(value) => {
            setLimit(value)
            setPage(1)
          }}
        />
        <span>条，共 {total} 条</span>
      </div>
    </div>
  )
}
