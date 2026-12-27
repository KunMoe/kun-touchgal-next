'use client'

import { useEffect, useRef, useState } from 'react'
import { kunFetchGet } from '~/utils/kunFetch'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { KunPagination } from '~/components/kun/Pagination'
import { KunLoading } from '~/components/kun/Loading'
import { KunNull } from '~/components/kun/Null'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { UserResourceCard } from './Card'
import type { UserResource as UserResourceType } from '~/types/api/user'

interface Props {
  resources: UserResourceType[]
  total: number
  uid: number
}

export const UserResource = ({ resources, total, uid }: Props) => {
  const [games, setGames] = useState<UserResourceType[]>(resources)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  // 陈旧响应守卫: 分页输入框在 loading 期间仍可跳页, 慢响应不得覆盖新页数据
  const latestFetchRequestIdRef = useRef(0)

  const fetchGames = async () => {
    const requestId = latestFetchRequestIdRef.current + 1
    latestFetchRequestIdRef.current = requestId
    setLoading(true)
    setError(null)
    try {
      const response = await kunFetchGet('/user/profile/resource', {
        uid,
        page,
        limit: 20
      })

      if (requestId !== latestFetchRequestIdRef.current) {
        return
      }
      if (typeof response === 'string') {
        kunErrorHandler(response, () => {})
        setError(response)
        return
      }
      setGames(response.resources)
    } catch (error) {
      if (requestId !== latestFetchRequestIdRef.current) {
        return
      }
      setError('获取资源失败, 请稍后重试')
      errorReporter(error)
    } finally {
      if (requestId === latestFetchRequestIdRef.current) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    if (page === 1) {
      // 作废在途请求, 防旧页响应覆盖 resources; 其 finally 被守卫跳过故须自清 loading
      latestFetchRequestIdRef.current += 1
      setGames(resources)
      setLoading(false)
      setError(null)
      return
    }
    fetchGames()
  }, [page, resources, uid])

  return (
    <div className="space-y-4">
      <KunListRegion className="space-y-4">
        {loading ? (
          <KunLoading hint="正在获取资源数据..." />
        ) : error !== null ? (
          <KunListError message={error} onRetry={() => void fetchGames()} />
        ) : !total ? (
          <KunNull message="这个孩子还没有发布过资源哦" />
        ) : (
          games.map((resource) => (
            <UserResourceCard key={resource.id} resource={resource} />
          ))
        )}
      </KunListRegion>

      {total > 20 && (
        <div className="flex justify-center">
          <KunPagination
            total={Math.ceil(total / 20)}
            page={page}
            onPageChange={setPage}
            isLoading={loading}
          />
        </div>
      )}
    </div>
  )
}
