import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import { foreignKeyViolation } from '~/prisma/__tests__/support/dbErrors'

const {
  parsePostMock,
  verifyHeaderCookieMock,
  transactionMock,
  relationCreateManyMock,
  relationDeleteManyMock,
  createDedupMessageMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  parsePostMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  transactionMock: vi.fn(),
  relationCreateManyMock: vi.fn(),
  relationDeleteManyMock: vi.fn(),
  createDedupMessageMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
}))

const events: string[] = []

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParsePostBody: parsePostMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/server/message/message', () => ({
  createDedupMessage: createDedupMessageMock
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    transaction: transactionMock,
    user_follow_relation: {
      deleteAndCount: relationDeleteManyMock
    }
  })
)

import { POST as followRoute } from '~/app/api/user/follow/follow/route'
import { POST as unfollowRoute } from '~/app/api/user/follow/unfollow/route'

const mockRequest = new Request('http://localhost') as unknown as Parameters<
  typeof followRoute
>[0]

const txClient = {
  user_follow_relation: { createAndCount: relationCreateManyMock }
}

beforeEach(() => {
  vi.clearAllMocks()
  events.length = 0
  parsePostMock.mockResolvedValue({ uid: 7 })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99 })
  transactionMock.mockImplementation(async (fn) => {
    events.push('transaction-start')
    const result = await fn(txClient)
    events.push('transaction-commit')
    return result
  })
  relationCreateManyMock.mockResolvedValue(1)
  relationDeleteManyMock.mockResolvedValue(1)
  createDedupMessageMock.mockResolvedValue(undefined)
  invalidateUnreadMock.mockImplementation(async (uid: number) => {
    events.push(`invalidate-unread:${uid}`)
  })
})

describe('POST /api/user/follow/follow', () => {
  it('成功关注: 幂等插入 (冲突即跳过)并经事务客户端发通知', async () => {
    const res = await followRoute(mockRequest)
    await expect(res.json()).resolves.toEqual({})

    expect(relationCreateManyMock).toHaveBeenCalledWith({
      data: [{ follower_id: 99, following_id: 7 }],
      onConflict: 'skip'
    })
    expect(createDedupMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'follow', recipient_id: 7 }),
      kunTxDouble(txClient)
    )
    // 被关注者未读缓存须在提交后失效 (L-01): 事务内失效会被并发读回填旧值
    expect(events).toEqual([
      'transaction-start',
      'transaction-commit',
      'invalidate-unread:7'
    ])
  })

  it('重复关注 (count 0) 幂等返回成功且不发通知', async () => {
    relationCreateManyMock.mockResolvedValue(0)

    const res = await followRoute(mockRequest)
    await expect(res.json()).resolves.toEqual({})
    expect(createDedupMessageMock).not.toHaveBeenCalled()
    // 失效无条件跟在事务后, 多一次 DEL 无害
    expect(invalidateUnreadMock).toHaveBeenCalledWith(7)
  })

  it('关注自己直接拒绝, 不开事务也不失效缓存', async () => {
    parsePostMock.mockResolvedValue({ uid: 99 })

    const res = await followRoute(mockRequest)
    await expect(res.json()).resolves.toBe('您不能关注自己')
    expect(transactionMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  it('目标用户不存在 (外键违例) 返回业务错误而非 500', async () => {
    relationCreateManyMock.mockRejectedValue(foreignKeyViolation())

    const res = await followRoute(mockRequest)
    await expect(res.json()).resolves.toBe('未找到用户')
    // 关注未落库, 不该白白 DEL 被关注者未读缓存
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
    expect(events).toEqual(['transaction-start'])
  })

  it('外键违例之外的事务失败原样抛出', async () => {
    relationCreateManyMock.mockRejectedValue(new Error('boom'))

    await expect(followRoute(mockRequest)).rejects.toThrow('boom')
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })
})

describe('POST /api/user/follow/unfollow', () => {
  it('用平铺条件的 DELETE 删除关系', async () => {
    const res = await unfollowRoute(mockRequest)
    await expect(res.json()).resolves.toEqual({})

    expect(relationDeleteManyMock).toHaveBeenCalledWith({
      where: { follower_id: 99, following_id: 7 }
    })
  })

  it('关系已在别处取消时不抛错', async () => {
    relationDeleteManyMock.mockResolvedValue(0)

    const res = await unfollowRoute(mockRequest)
    await expect(res.json()).resolves.toEqual({})
  })
})
