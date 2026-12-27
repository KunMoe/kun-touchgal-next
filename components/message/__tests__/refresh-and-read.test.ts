import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Message } from '~/types/api/message'
import type { PrivateMessage } from '~/types/api/conversation'
import type { KunIsoDate } from '~/types/date'

// 没有 DOM 测试层: 用服务端渲染器跑真的容器, effect 就地执行一次。列表的状态由替身直接给,
// 只看容器自己的两条规则: 什么时候发已读, 切回来时刷不刷列表
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => void effect(),
  useLayoutEffect: () => undefined
}))

const { fetchPut, list, onVisible } = vi.hoisted(() => ({
  fetchPut: vi.fn(),
  list: { current: {} as Record<string, unknown> },
  onVisible: vi.fn()
}))

vi.mock('~/utils/kunFetch', () => ({
  kunFetchPut: fetchPut,
  kunFetchGet: vi.fn(),
  kunFetchDelete: vi.fn()
}))
vi.mock('~/hooks/useKunPagedList', () => ({
  useKunPagedList: () => list.current
}))
vi.mock('~/hooks/useKunInfiniteList', () => ({
  useKunInfiniteList: () => list.current
}))
vi.mock('~/hooks/useKunRefreshOnVisible', () => ({
  useKunRefreshOnVisible: onVisible
}))
vi.mock('../MessageCard', () => ({ MessageCard: () => null }))
vi.mock('../chat/ChatMessage', () => ({ ChatMessage: () => null }))
vi.mock('../chat/ChatInput', () => ({ ChatInput: () => null }))
vi.mock('../chat/DeleteConversationButton', () => ({
  DeleteConversationButton: () => null
}))
vi.mock('~/components/ui/Button', () => ({ KunButton: () => null }))
vi.mock('~/components/ui/LinkButton', () => ({ KunLinkButton: () => null }))
vi.mock('~/components/kun/floating-card/KunAvatar', () => ({
  KunAvatar: () => null
}))

import { MessageContainer } from '../Container'
import { ChatContainer } from '../chat/ChatContainer'

const created = '2026-12-27T00:00:00.000Z' as KunIsoDate

const setList = (state: Record<string, unknown>) => {
  const refresh = vi.fn()
  list.current = {
    status: 'ready',
    error: null,
    total: 1,
    query: { page: 1, limit: 30 },
    loadedPage: 1,
    hasMore: false,
    refresh,
    ...state
  }
  return refresh
}

const returnToPage = () => (onVisible.mock.lastCall![1] as () => void)()

beforeEach(() => {
  fetchPut.mockReset()
  fetchPut.mockResolvedValue('x')
  onVisible.mockReset()
  vi.stubGlobal('document', { title: '' })
})

describe('通知页', () => {
  const row = (id: number, status: number): Message => ({
    id,
    type: 'comment',
    content: '',
    status,
    link: '/',
    created,
    sender: null
  })
  const mount = (initialMessages: Message[]) =>
    renderToStaticMarkup(
      createElement(MessageContainer, { initialMessages, total: 1 })
    )

  // 别的类型、别的页上的未读在首屏里看不到, 进入页面照样全部标掉
  it('进入页面就标已读, 首屏里有没有未读的都一样', () => {
    const initial = [row(1, 1)]
    setList({ items: initial })
    mount(initial)
    expect(fetchPut.mock.calls).toEqual([['/message/read']])
  })

  it('之后取回的列表里有未读的才再标一次', () => {
    setList({ items: [row(2, 0), row(1, 1)] })
    mount([row(1, 1)])
    expect(fetchPut.mock.calls).toEqual([['/message/read']])

    fetchPut.mockClear()
    setList({ items: [row(1, 1)] })
    mount([row(1, 1)])
    expect(fetchPut).not.toHaveBeenCalled()
  })

  it('切回来时在后台刷新, 不切骨架', () => {
    const refresh = setList({ items: [] })
    mount([])
    returnToPage()
    expect(refresh.mock.calls).toEqual([[{ background: true }]])
  })
})

describe('私聊页', () => {
  const message: PrivateMessage = {
    id: 1,
    content: 'hi',
    isDeleted: false,
    editedAt: null,
    created,
    sender: { id: 8, name: 'B', avatar: '' }
  }
  const mount = (state: Record<string, unknown>) => {
    const refresh = setList({ items: [message], ...state })
    renderToStaticMarkup(
      createElement(ChatContainer, {
        conversationId: 3,
        initialMessages: [message],
        total: 1,
        otherUser: message.sender
      })
    )
    returnToPage()
    return refresh
  }

  it('只有第 1 页时, 切回来在后台刷新', () => {
    expect(mount({}).mock.calls).toEqual([[{ background: true }]])
    expect(fetchPut.mock.calls).toEqual([['/message/conversation/3/read']])
  })

  // 后台刷新拿第 1 页换掉整份列表
  it('已经翻出更早的消息、或正在取更早的一页: 不刷新', () => {
    expect(mount({ loadedPage: 2 })).not.toHaveBeenCalled()
    expect(mount({ status: 'loading' })).not.toHaveBeenCalled()
  })
})
