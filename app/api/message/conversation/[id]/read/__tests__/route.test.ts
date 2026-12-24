import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  verifyHeaderCookieMock,
  conversationFindUniqueMock,
  conversationUpdateManyMock,
  transactionMock,
  queryRawMock,
  getUnreadMessageStatusMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  conversationFindUniqueMock: vi.fn(),
  conversationUpdateManyMock: vi.fn(),
  transactionMock: vi.fn(),
  queryRawMock: vi.fn(),
  getUnreadMessageStatusMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
}))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user_conversation: {
      first: conversationFindUniqueMock,
      updateAndCount: conversationUpdateManyMock
    },
    transaction: transactionMock,
    query: queryRawMock
  })
)

vi.mock('~/app/api/message/unread/service', () => ({
  getUnreadMessageStatus: getUnreadMessageStatusMock
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))

import { PUT } from '~/app/api/message/conversation/[id]/read/route'

const UID = 7
const params = Promise.resolve({ id: '1' })

describe('conversation/[id]/read PUT', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    verifyHeaderCookieMock.mockResolvedValue({ uid: UID })
    conversationFindUniqueMock.mockResolvedValue({
      id: 1,
      user_a_id: UID,
      user_b_id: 99
    })
    conversationUpdateManyMock.mockResolvedValue(1)
    invalidateUnreadMock.mockResolvedValue(undefined)
    getUnreadMessageStatusMock.mockResolvedValue({
      hasUnreadNotification: false,
      hasUnreadConversation: false
    })
  })

  // 未读只有会话行上的计数一个事实源 (逐条消息的 status 已退役): 清零是一条自带守卫的
  // UPDATE, 与发送事务的递增在行锁上串行, 不再需要事务首条的 FOR UPDATE
  it('已读是对会话行的一条条件更新, 不开事务、不显式加锁', async () => {
    await PUT({} as never, { params })

    expect(conversationUpdateManyMock).toHaveBeenCalledTimes(1)
    expect(conversationUpdateManyMock).toHaveBeenCalledWith({
      where: { id: 1, user_a_id: UID },
      data: { user_a_unread_count: 0 }
    })
    expect(transactionMock).not.toHaveBeenCalled()
    expect(queryRawMock).not.toHaveBeenCalled()
  })

  it.each([
    { side: 'a', ends: { user_a_id: UID, user_b_id: 99 } },
    { side: 'b', ends: { user_a_id: 3, user_b_id: UID } }
  ] as const)(
    '读者是 user_$side 时只清零自己那一列',
    async ({ side, ends }) => {
      conversationFindUniqueMock.mockResolvedValue({ id: 1, ...ends })

      await PUT({} as never, { params })

      expect(conversationUpdateManyMock).toHaveBeenCalledWith({
        where: { id: 1, [`user_${side}_id`]: UID },
        data: { [`user_${side}_unread_count`]: 0 }
      })
    }
  )

  // 会话在读取与清零之间被删掉: 回业务错误而不是 500, 也不失效缓存 (bc731085)
  it('条件更新命中 0 行时返回「会话不存在」, 不失效缓存', async () => {
    conversationUpdateManyMock.mockResolvedValue(0)

    const res = await PUT({} as never, { params })

    expect(await res.json()).toBe('会话不存在')
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
    expect(getUnreadMessageStatusMock).not.toHaveBeenCalled()
  })

  it('invalidates the unread cache before recomputing status', async () => {
    const res = await PUT({} as never, { params })

    expect(invalidateUnreadMock).toHaveBeenCalledWith(UID)
    expect(getUnreadMessageStatusMock).toHaveBeenCalledWith(UID)
    expect(conversationUpdateManyMock.mock.invocationCallOrder[0]).toBeLessThan(
      invalidateUnreadMock.mock.invocationCallOrder[0]
    )
    expect(invalidateUnreadMock.mock.invocationCallOrder[0]).toBeLessThan(
      getUnreadMessageStatusMock.mock.invocationCallOrder[0]
    )
    expect(await res.json()).toEqual({
      hasUnreadNotification: false,
      hasUnreadConversation: false
    })
  })

  it('does not write or invalidate when the conversation is inaccessible', async () => {
    conversationFindUniqueMock.mockResolvedValue({
      id: 1,
      user_a_id: 100,
      user_b_id: 200
    })

    const res = await PUT({} as never, { params })

    expect(await res.json()).toBe('无权访问此会话')
    expect(conversationUpdateManyMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
    expect(getUnreadMessageStatusMock).not.toHaveBeenCalled()
  })

  // 越界值进了查询, 库会以 22003 拒绝, 必须在 handler 就截断
  it('会话 ID 越过 int4 时拒绝, 不触达 prisma', async () => {
    const res = await PUT({} as never, {
      params: Promise.resolve({ id: '99999999999' })
    })

    expect(await res.json()).toBe('无效的会话 ID')
    expect(conversationFindUniqueMock).not.toHaveBeenCalled()
    expect(conversationUpdateManyMock).not.toHaveBeenCalled()
  })
})
