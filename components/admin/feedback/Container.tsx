'use client'

import { useEffect, useRef, useState } from 'react'
import { kunFetchGet } from '~/utils/kunFetch'
import { errorReporter } from '~/utils/kunErrorHandler'
import { KunCardSkeleton } from '~/components/kun/CardSkeleton'
import { useMounted } from '~/hooks/useMounted'
import { FeedbackCard } from './FeedbackCard'
import { KunPagination } from '~/components/kun/Pagination'
import { KunSelect } from '~/components/ui/Select'
import type { AdminFeedback } from '~/types/api/admin'
import type { KunSelectOption } from '~/components/ui/Select'
import toast from 'react-hot-toast'

const pageSizeOptions: KunSelectOption<number>[] = [30, 50, 100, 500].map(
  (value) => ({ value, label: String(value) })
)

interface Props {
  initialFeedbacks: AdminFeedback[]
  total: number
}

export const Feedback = ({ initialFeedbacks, total: initialTotal }: Props) => {
  const [feedbacks, setFeedbacks] = useState<AdminFeedback[]>(initialFeedbacks)
  const [total, setTotal] = useState(initialTotal)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(30)
  const isMounted = useMounted()

  const [loading, setLoading] = useState(false)
  const latestFetchRequestIdRef = useRef(0)
  const fetchData = async () => {
    const requestId = latestFetchRequestIdRef.current + 1
    latestFetchRequestIdRef.current = requestId
    setLoading(true)
    try {
      const res = await kunFetchGet<
        KunResponse<{
          feedbacks: AdminFeedback[]
          total: number
        }>
      >('/admin/feedback', {
        page,
        limit
      })
      if (requestId !== latestFetchRequestIdRef.current) {
        return
      }
      if (typeof res === 'string') {
        toast.error(res)
        return
      }
      setFeedbacks(res.feedbacks)
      setTotal(res.total)
    } catch (error) {
      if (requestId !== latestFetchRequestIdRef.current) {
        return
      }
      errorReporter(error)
    } finally {
      if (requestId === latestFetchRequestIdRef.current) {
        setLoading(false)
      }
    }
  }

  // 处理成功后就地把该条标记为已处理, 不整表刷新
  const handleFeedbackHandled = (feedbackId: number, reply: string) => {
    setFeedbacks((prev) =>
      prev.map((feedback) =>
        feedback.id === feedbackId
          ? { ...feedback, status: 'handled', reply }
          : feedback
      )
    )
  }

  useEffect(() => {
    if (!isMounted) {
      return
    }
    fetchData()
  }, [page, limit])

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Gal 反馈管理</h1>

      <div className="space-y-4">
        {loading ? (
          <KunCardSkeleton count={3} />
        ) : (
          <>
            {feedbacks.map((feedback) => (
              <FeedbackCard
                key={feedback.id}
                feedback={feedback}
                onHandled={handleFeedbackHandled}
              />
            ))}
          </>
        )}
      </div>

      <div className="flex justify-center">
        <KunPagination
          total={Math.ceil(total / limit)}
          page={page}
          onPageChange={setPage}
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
