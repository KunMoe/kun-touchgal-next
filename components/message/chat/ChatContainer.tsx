'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react'
import { KunLinkButton } from '~/components/ui/LinkButton'
import { Card, CardBody, CardHeader } from '~/components/ui/Card'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { KunNull } from '~/components/kun/Null'
import { ChatMessage } from './ChatMessage'
import { ChatInput } from './ChatInput'
import { DeleteConversationButton } from './DeleteConversationButton'
import { KunAvatar } from '~/components/kun/floating-card/KunAvatar'
import { kunFetchGet, kunFetchPut } from '~/utils/kunFetch'
import type { KunApiOut } from '~/types/api/contract'
import { kunDocumentTitle } from '~/utils/pageMetadata'
import { useUserStore } from '~/store/userStore'
import { applyUnreadSnapshot } from '~/store/session'
import { useKunInfiniteList } from '~/hooks/useKunInfiniteList'
import { useKunRefreshOnVisible } from '~/hooks/useKunRefreshOnVisible'
import { CHAT_REFRESH_INTERVAL_MS } from '~/constants/message'
import toast from 'react-hot-toast'
import type {
  MessageUpdateData,
  PrivateMessage
} from '~/types/api/conversation'
import type { KunIsoDate } from '~/types/date'

interface Props {
  conversationId: number
  initialMessages: PrivateMessage[]
  total: number
  otherUser: KunUser
}

interface HistoryQuery {
  page: number
  limit: number
  conversationId: number
}

const sortMessagesByTime = (msgs: PrivateMessage[]) => {
  return [...msgs].sort(
    (a, b) => new Date(a.created).getTime() - new Date(b.created).getTime()
  )
}

const fetchHistoryPage = async (query: HistoryQuery) => {
  const response = await kunFetchGet<
    KunApiOut<'GET', '/message/conversation/[id]'>
  >(`/message/conversation/${query.conversationId}`, {
    page: query.page,
    limit: query.limit
  })
  return typeof response === 'string'
    ? response
    : { items: response.messages, total: response.total }
}

export const ChatContainer = ({
  conversationId,
  initialMessages,
  total,
  otherUser
}: Props) => {
  // 失败即停 (#23): 未登录 / 无效 ID / 无权访问都是持久状态, 不再自动加载, 由用户刷新恢复
  const list = useKunInfiniteList<PrivateMessage, HistoryQuery>({
    query: { page: 1, limit: 30, conversationId },
    initial: { items: initialMessages, total },
    // 后退回来时载荷是离开前的: 自己发的、改的、删的与对方这期间的回复都不在里面,
    // 而下面的已读请求照样把回复标成已读
    refreshOnRestore: true,
    getId: (msg) => msg.id,
    grow: 'prepend',
    fetchPage: fetchHistoryPage,
    onFailure: (message) => toast.error(message)
  })
  const { insertLocal, patchLocal } = list
  const messages = useMemo(() => sortMessagesByTime(list.items), [list.items])
  const loading = list.status === 'loading'
  // 对方最新的一条; 往上翻出更早的消息时不变
  const latestIncomingId = useMemo(
    () =>
      list.items.reduce(
        (latest, msg) =>
          msg.sender.id === otherUser.id ? Math.max(latest, msg.id) : latest,
        0
      ),
    [list.items, otherUser.id]
  )
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const user = useUserStore((state) => state.user)
  const isAtBottomRef = useRef(true)
  // 加载更早的一页时记下滚动高度, 那一页落地后按增量把视口留在原来那条消息上
  const scrollAnchorRef = useRef<number | null>(null)

  // 后台刷新拿第 1 页换掉整份列表: 已经翻出更早的消息、或正在取更早的一页时不刷, 否则翻出来的历史
  // 没了、视口跳走
  useKunRefreshOnVisible(CHAT_REFRESH_INTERVAL_MS, () => {
    if (list.loadedPage === 1 && !loading) {
      list.refresh({ background: true })
    }
  })

  const scrollToBottom = useCallback(() => {
    const container = scrollContainerRef.current
    if (container) {
      container.scrollTop = container.scrollHeight
    }
  }, [])

  // 最后一条下面有 32px 留白 (它的 mb-4 加容器的 p-4), 差在这以内也算停在底部
  const handleScroll = () => {
    const container = scrollContainerRef.current
    if (container) {
      isAtBottomRef.current =
        container.scrollHeight - container.scrollTop - container.clientHeight <
        40
    }
  }

  useLayoutEffect(() => {
    if (loading) {
      scrollAnchorRef.current = scrollContainerRef.current?.scrollHeight ?? null
    }
  }, [loading])

  useLayoutEffect(() => {
    const container = scrollContainerRef.current
    const previousScrollHeight = scrollAnchorRef.current
    scrollAnchorRef.current = null
    if (container && previousScrollHeight !== null) {
      container.scrollTop = container.scrollHeight - previousScrollHeight
    }
  }, [list.loadedPage])

  // 进入会话时停在底部; 之后消息变了 (后退或切回来补取到的), 原来停在底部的仍停在底部, 往上翻着的不动
  useLayoutEffect(() => {
    if (isAtBottomRef.current) {
      scrollToBottom()
    }
  }, [messages, scrollToBottom])

  const handleMessageSent = useCallback(
    (newMessage: { id: number; content: string; created: KunIsoDate }) => {
      const message: PrivateMessage = {
        id: newMessage.id,
        content: newMessage.content,
        isDeleted: false,
        editedAt: null,
        created: newMessage.created,
        sender: {
          id: user.uid,
          name: user.name,
          avatar: user.avatar
        }
      }
      insertLocal(message, 'end')
      requestAnimationFrame(() => {
        scrollToBottom()
      })
    },
    [user, scrollToBottom, insertLocal]
  )

  const handleMessageUpdated = useCallback(
    (messageId: number, data: MessageUpdateData) => {
      if (data.action === 'delete') {
        patchLocal(messageId, { isDeleted: true })
      } else {
        patchLocal(messageId, {
          content: data.content,
          editedAt: data.editedAt
        })
      }
    },
    [patchLocal]
  )

  useEffect(() => {
    document.title = kunDocumentTitle(`与${otherUser.name}的私聊`)
  }, [otherUser.name])

  // 进入会话时标一次已读, 补取到对方的新消息之后再标一次
  useEffect(() => {
    const markAsRead = async () => {
      const response = await kunFetchPut<
        KunApiOut<'PUT', '/message/conversation/[id]/read'>
      >(`/message/conversation/${conversationId}/read`)
      if (typeof response !== 'string') {
        applyUnreadSnapshot(response)
      }
    }
    markAsRead()
  }, [conversationId, latestIncomingId])

  return (
    <Card className="h-[calc(100vh-200px)] min-h-[500px]">
      <CardHeader className="border-b border-default-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <KunLinkButton
            href="/message/chat"
            variant="light"
            isIconOnly
            aria-label="返回私聊列表"
            size="sm"
          >
            <ArrowLeft className="size-4" />
          </KunLinkButton>
          <KunAvatar
            uid={otherUser.id}
            avatarProps={{
              src: otherUser.avatar,
              name: otherUser.name,
              size: 'sm'
            }}
          />
          <span className="font-semibold">{otherUser.name}</span>
        </div>

        <DeleteConversationButton
          conversationId={conversationId}
          otherUserName={otherUser.name}
        />
      </CardHeader>

      <CardBody className="flex flex-col p-0">
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto p-4"
        >
          {list.hasMore && (
            <div ref={list.sentinelRef} className="flex justify-center py-2">
              {loading && (
                <Loader2 className="size-5 animate-spin text-default-400" />
              )}
            </div>
          )}

          {messages.length === 0 ? (
            <KunNull message="暂无消息，发送第一条消息吧" />
          ) : (
            <>
              {messages.map((msg) => (
                <ChatMessage
                  key={msg.id}
                  message={msg}
                  isOwn={msg.sender.id === user.uid}
                  conversationId={conversationId}
                  onMessageUpdated={handleMessageUpdated}
                />
              ))}
            </>
          )}
        </div>

        <div className="border-t border-default-200 p-4">
          <ChatInput
            conversationId={conversationId}
            onMessageSent={handleMessageSent}
          />
        </div>
      </CardBody>
    </Card>
  )
}
