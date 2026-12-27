'use client'

import { useEffect, useState } from 'react'
import { useDebounce } from 'use-debounce'
import toast from 'react-hot-toast'
import { KunPagination } from '~/components/kun/Pagination'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { CompanyHeader } from './CompanyHeader'
import { SearchCompanies } from './SearchCompanies'
import { CompanyList } from './CompanyList'
import { useKunKeyedQuery } from '~/hooks/useKunKeyedQuery'
import { useKunPagedList } from '~/hooks/useKunPagedList'
import { kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { TAG_COMPANY_LIST_PAGE_SIZE } from '~/utils/galgameFilter'
import { parseSearchTerms } from '~/utils/term/parseSearchTerms'
import type { FC } from 'react'
import type { Company as CompanyType } from '~/types/api/company'

interface CompanyQuery {
  page: number
  limit: number
}

const fetchCompanyPage = async (query: CompanyQuery) => {
  const response = await kunFetchGet('/company/all', {
    page: query.page,
    limit: query.limit
  })
  return typeof response === 'string'
    ? response
    : { items: response.companies, total: response.total }
}

const searchCompanies = async (key: string) => {
  // 超过 10 组时返回的错误消息按失败处理, 不发请求
  const terms = parseSearchTerms(key)
  return typeof terms === 'string'
    ? terms
    : kunFetchPost('/company/search', { query: terms })
}

interface Props {
  initialCompanies: CompanyType[]
  initialTotal: number
}

export const Container: FC<Props> = ({ initialCompanies, initialTotal }) => {
  // 浏览与搜索各持一份列表, 按有没有生效的关键词决定显示哪一份。两条路径写同一份时, 晚到的旧应答
  // 会盖掉后来的
  const browse = useKunPagedList<CompanyType, CompanyQuery>({
    query: { page: 1, limit: TAG_COMPANY_LIST_PAGE_SIZE },
    initial: { items: initialCompanies, total: initialTotal },
    getId: (company) => company.id,
    fetchPage: fetchCompanyPage,
    onFailure: (message) => toast.error(message)
  })

  const [query, setQuery] = useState('')
  // 回车与搜索按钮立刻提交当前输入, 其余时候等输入停 500ms
  const [debouncedQuery, debounceControl] = useDebounce(query, 500)
  // 清空输入框立刻回到浏览的列表, 不等防抖
  const searchKey = query.trim() ? debouncedQuery.trim() : ''
  const search = useKunKeyedQuery({
    key: searchKey,
    enabled: searchKey !== '',
    fetch: searchCompanies,
    onFailure: (message) => toast.error(message)
  })
  // 换键的那一帧状态机还停在旧键上, 旧键的结果不能当成新键的显示
  const searching =
    search.status === 'loading' ||
    (search.status === 'ready' && search.dataKey !== searchKey)

  // 搜索着新建的会社: 搜索结果不收本地写入, 记在这里排到最前, 换了关键词就清掉
  const [created, setCreated] = useState<CompanyType[]>([])
  useEffect(() => {
    setCreated([])
  }, [searchKey])

  const handleCreated = (company: CompanyType) => {
    browse.insertLocal(company, 'start')
    setCreated((prev) => [company, ...prev])
  }

  const handleSearch = () => {
    if (query.trim() !== searchKey) {
      debounceControl.flush()
    } else if (searchKey) {
      // 词没变时换键不会触发取数, 由这里重取
      search.refetch()
    }
  }

  const active = searchKey
    ? {
        items: [
          ...created,
          ...(search.data ?? []).filter(
            ({ id }) => !created.some((company) => company.id === id)
          )
        ],
        loading: false,
        error: search.error,
        retry: search.refetch
      }
    : {
        items: browse.items,
        loading: browse.status === 'loading',
        error: browse.error,
        retry: () => browse.refresh()
      }

  return (
    <div className="flex flex-col w-full my-4 space-y-8">
      <CompanyHeader setNewCompany={handleCreated} />

      <SearchCompanies
        query={query}
        setQuery={setQuery}
        handleSearch={handleSearch}
        searching={searching}
      />

      {/* 搜索中的提示由搜索框画, 这里留空; 容器自己不卸载 (见 KunListRegion) */}
      <KunListRegion>
        {searching ? null : active.error !== null ? (
          <KunListError message={active.error} onRetry={active.retry} />
        ) : (
          <CompanyList
            companies={active.items}
            loading={active.loading}
            searching={searching}
          />
        )}
      </KunListRegion>

      {browse.total > TAG_COMPANY_LIST_PAGE_SIZE && !query.trim() && (
        <div className="flex justify-center">
          <KunPagination
            total={Math.ceil(browse.total / TAG_COMPANY_LIST_PAGE_SIZE)}
            page={browse.query.page}
            onPageChange={browse.setPage}
            isLoading={browse.status === 'loading'}
          />
        </div>
      )}
    </div>
  )
}
