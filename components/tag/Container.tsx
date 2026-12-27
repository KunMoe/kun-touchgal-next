'use client'

import { useEffect, useState } from 'react'
import { useDebounce } from 'use-debounce'
import toast from 'react-hot-toast'
import { KunPagination } from '~/components/kun/Pagination'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { KunNull } from '~/components/kun/Null'
import { TagHeader } from './TagHeader'
import { SearchTags } from './SearchTag'
import { TagList } from './TagList'
import { useKunKeyedQuery } from '~/hooks/useKunKeyedQuery'
import { useKunPagedList } from '~/hooks/useKunPagedList'
import { kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { TAG_COMPANY_LIST_PAGE_SIZE } from '~/utils/galgameFilter'
import { parseSearchTerms } from '~/utils/term/parseSearchTerms'
import type { Tag as TagType } from '~/types/api/tag'

interface TagQuery {
  page: number
  limit: number
}

const fetchTagPage = async (query: TagQuery) => {
  const response = await kunFetchGet('/tag/all', {
    page: query.page,
    limit: query.limit
  })
  return typeof response === 'string'
    ? response
    : { items: response.tags, total: response.total }
}

const searchTags = async (key: string) => {
  // 超过 10 组时返回的错误消息按失败处理, 不发请求
  const terms = parseSearchTerms(key)
  return typeof terms === 'string'
    ? terms
    : kunFetchPost('/tag/search', { query: terms })
}

interface Props {
  initialTags: TagType[]
  initialTotal: number
  uid?: number
}

export const Container = ({ initialTags, initialTotal, uid }: Props) => {
  // 游客不取数, 只画登录提示
  const enabled = Boolean(uid)
  // 浏览与搜索各持一份列表, 按有没有生效的关键词决定显示哪一份。两条路径写同一份时, 晚到的旧应答
  // 会盖掉后来的
  const browse = useKunPagedList<TagType, TagQuery>({
    query: { page: 1, limit: TAG_COMPANY_LIST_PAGE_SIZE },
    initial: { items: initialTags, total: initialTotal },
    getId: (tag) => tag.id,
    fetchPage: fetchTagPage,
    enabled,
    onFailure: (message) => toast.error(message)
  })

  const [query, setQuery] = useState('')
  // 回车与搜索按钮立刻提交当前输入, 其余时候等输入停 500ms
  const [debouncedQuery, debounceControl] = useDebounce(query, 500)
  // 清空输入框立刻回到浏览的列表, 不等防抖
  const searchKey = query.trim() ? debouncedQuery.trim() : ''
  const search = useKunKeyedQuery({
    key: searchKey,
    enabled: enabled && searchKey !== '',
    fetch: searchTags,
    onFailure: (message) => toast.error(message)
  })
  // 换键的那一帧状态机还停在旧键上, 旧键的结果不能当成新键的显示
  const searching =
    search.status === 'loading' ||
    (search.status === 'ready' && search.dataKey !== searchKey)

  // 搜索着新建的标签: 搜索结果不收本地写入, 记在这里排到最前, 换了关键词就清掉
  const [created, setCreated] = useState<TagType[]>([])
  useEffect(() => {
    setCreated([])
  }, [searchKey])

  const handleCreated = (tag: TagType) => {
    browse.insertLocal(tag, 'start')
    setCreated((prev) => [tag, ...prev])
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
            ({ id }) => !created.some((tag) => tag.id === id)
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
      <TagHeader setNewTag={handleCreated} />

      {uid ? (
        <>
          <SearchTags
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
              <TagList
                tags={active.items}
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
        </>
      ) : (
        <KunNull message="请登录后查看游戏标签" />
      )}
    </div>
  )
}
