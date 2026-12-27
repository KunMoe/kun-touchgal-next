'use client'

import { useEffect, useState } from 'react'
import { KunLoading } from '~/components/kun/Loading'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { MessageCard } from './MessageCard'
import { kunFetchDelete, kunFetchGet, kunFetchPut } from '~/utils/kunFetch'
import { KunNull } from '~/components/kun/Null'
import {
  MESSAGE_REFRESH_INTERVAL_MS,
  MESSAGE_STATUS,
  MESSAGE_TYPE
} from '~/constants/message'
import toast from 'react-hot-toast'
import { KunPagination } from '~/components/kun/Pagination'
import { Trash2 } from 'lucide-react'
import { useKunPagedList } from '~/hooks/useKunPagedList'
import { useKunRefreshOnVisible } from '~/hooks/useKunRefreshOnVisible'
import { applyUnreadSnapshot } from '~/store/session'
import type { Message } from '~/types/api/message'
import { KunButton } from '~/components/ui/Button'

interface Props {
  initialMessages: Message[]
  total: number
  type?: (typeof MESSAGE_TYPE)[number]
}

interface MessageQuery {
  page: number
  limit: number
  // 空串为全部类型。每个类型是单独的路由, 挂载后不变
  type: (typeof MESSAGE_TYPE)[number] | ''
}

const fetchMessagePage = async (query: MessageQuery) => {
  const response = await kunFetchGet('/message/all', {
    ...(query.type ? { type: query.type } : {}),
    page: query.page,
    limit: query.limit
  })
  return typeof response === 'string'
    ? response
    : { items: response.messages, total: response.total }
}

const readAllMessage = async () => {
  const res = await kunFetchPut('/message/read')
  if (typeof res === 'string') {
    toast.error(res)
  } else {
    applyUnreadSnapshot(res)
  }
}

const MessageList = ({ initialMessages, total, type }: Props) => {
  const currentType = type ?? ''
  const list = useKunPagedList<Message, MessageQuery>({
    query: { page: 1, limit: 30, type: currentType },
    initial: { items: initialMessages, total },
    // 后退回来时载荷是离开前的, 下面的已读请求却会把这期间的新通知一并标掉
    refreshOnRestore: true,
    getId: (msg) => msg.id,
    fetchPage: fetchMessagePage
  })
  const loading = list.status === 'loading'
  const [clearing, setClearing] = useState(false)
  const { items } = list

  useKunRefreshOnVisible(MESSAGE_REFRESH_INTERVAL_MS, () =>
    list.refresh({ background: true })
  )

  // 进入页面即全部已读 (不分类型)。之后取回的列表里又有未读的才再发一次: 等列表到了再发, 新来的才以
  // 「新消息」显示; 停在别的页或别的类型、看不到新通知时不发, 红点留着
  useEffect(() => {
    if (
      items === initialMessages ||
      items.some((msg) => msg.status === MESSAGE_STATUS.unread)
    ) {
      void readAllMessage()
    }
  }, [items, initialMessages])

  const handleClearReadMessages = async () => {
    try {
      setClearing(true)

      const response = await kunFetchDelete('/message/read', {
        type: currentType
      })
      if (typeof response === 'string') {
        toast.error(response)
        return
      }

      toast.success('已清理已读信息')

      if (list.query.page !== 1) {
        list.setPage(1)
      } else {
        list.refresh()
      }
    } catch {
      toast.error('清理已读信息失败, 请稍后重试')
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="space-y-4">
      <KunButton
        color="danger"
        variant="flat"
        startContent={<Trash2 className="size-4" />}
        isDisabled={loading || !list.total}
        isPending={clearing}
        onPress={handleClearReadMessages}
        fullWidth
      >
        清理已读信息
      </KunButton>

      {/* 只装列表区 (见 KunListRegion): 上面的按钮放在外面 */}
      <KunListRegion>
        {loading ? (
          <KunLoading hint="正在获取消息数据..." />
        ) : list.status === 'error' ? (
          <KunListError
            message={list.error ?? ''}
            onRetry={() => list.refresh()}
          />
        ) : !list.items.length ? (
          <KunNull message="暂无消息" />
        ) : (
          <div className="space-y-4">
            {list.items.map((msg) => (
              <MessageCard key={msg.id} msg={msg} />
            ))}
          </div>
        )}
      </KunListRegion>

      {list.total > 30 && (
        <div className="flex justify-center">
          <KunPagination
            total={Math.ceil(list.total / 30)}
            page={list.query.page}
            onPageChange={list.setPage}
            isLoading={loading}
          />
        </div>
      )}
    </div>
  )
}

// 已经在通知页时再点铃铛或「全部消息」, 页面会重取首屏, 但列表只在挂载时收 initial。铃铛一点红点就灭,
// 列表却停在原来那一页, 新通知就没人看见了: 首屏换了最新的一条就重新挂载
export const MessageContainer = (props: Props) => (
  <MessageList key={props.initialMessages[0]?.id ?? 0} {...props} />
)
