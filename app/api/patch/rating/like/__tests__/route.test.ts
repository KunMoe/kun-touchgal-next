import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as z from 'zod'
import { Prisma } from '~/prisma/generated/prisma/client'

const {
  parsePutBodyMock,
  verifyHeaderCookieMock,
  ratingFindUniqueMock,
  likeFindUniqueMock,
  likeDeleteMock,
  likeCreateMock,
  likeDeleteManyMock,
  likeCreateManyMock,
  messageDeleteManyMock,
  userUpdateMock,
  ledgerCreateManyMock,
  ledgerFindFirstMock,
  ledgerDeleteMock,
  executeRawMock,
  transactionMock,
  createDedupMessageMock,
  invalidateUserSessionMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  parsePutBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  ratingFindUniqueMock: vi.fn(),
  likeFindUniqueMock: vi.fn(),
  likeDeleteMock: vi.fn(),
  likeCreateMock: vi.fn(),
  likeDeleteManyMock: vi.fn(),
  likeCreateManyMock: vi.fn(),
  messageDeleteManyMock: vi.fn(),
  userUpdateMock: vi.fn(),
  ledgerCreateManyMock: vi.fn(),
  ledgerFindFirstMock: vi.fn(),
  ledgerDeleteMock: vi.fn(),
  executeRawMock: vi.fn(),
  transactionMock: vi.fn(),
  createDedupMessageMock: vi.fn(),
  invalidateUserSessionMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
}))

const transactionClient = {
  $executeRaw: executeRawMock,
  patch_rating_like: {
    deleteMany: likeDeleteManyMock,
    createMany: likeCreateManyMock,
    delete: likeDeleteMock,
    create: likeCreateMock
  },
  user_message: {
    deleteMany: messageDeleteManyMock
  },
  user: {
    update: userUpdateMock
  },
  point_ledger: {
    createMany: ledgerCreateManyMock,
    findFirst: ledgerFindFirstMock,
    delete: ledgerDeleteMock
  }
}

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParsePutBody: parsePutBodyMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/server/message/message', () => ({
  createDedupMessage: createDedupMessageMock
}))

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: invalidateUserSessionMock
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch_rating: { findUnique: ratingFindUniqueMock },
    patch_rating_like: { findUnique: likeFindUniqueMock },
    $transaction: transactionMock
  }
}))

import { PUT } from '~/app/api/patch/rating/like/route'

const mockRequest = new Request('http://localhost') as unknown as Parameters<
  typeof PUT
>[0]

const RATING_LINK = '/kun123?tab=rating&ratingId=5'

beforeEach(() => {
  vi.clearAllMocks()
  parsePutBodyMock.mockResolvedValue({ ratingId: 5, isLike: true })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99 })
  ratingFindUniqueMock.mockResolvedValue({
    id: 5,
    user_id: 1,
    status: 0,
    short_summary: '很好玩',
    patch: { unique_id: 'kun123', name: 'Test Galgame' }
  })
  executeRawMock.mockResolvedValue(1)
  likeDeleteManyMock.mockResolvedValue({ count: 0 })
  likeCreateManyMock.mockResolvedValue({ count: 1 })
  messageDeleteManyMock.mockResolvedValue({ count: 1 })
  userUpdateMock.mockResolvedValue({})
  ledgerCreateManyMock.mockResolvedValue({ count: 1 })
  ledgerFindFirstMock.mockResolvedValue({ id: 31, created: new Date() })
  createDedupMessageMock.mockResolvedValue(undefined)
  invalidateUserSessionMock.mockResolvedValue(undefined)
  invalidateUnreadMock.mockResolvedValue(undefined)
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) =>
      callback(transactionClient)
  )
})

describe('PUT /api/patch/rating/like', () => {
  // 481004 通告锁已退役 (server/db/locks.ts 的 RETIRED_ADVISORY_DOMAIN): 同一 (用户, 目标) 的
  // 并发请求由点赞表的唯一约束排队, 真库契约在 app/api/patch/__tests__/like.db.test.ts
  it('takes no advisory lock', async () => {
    await PUT(mockRequest)

    expect(executeRawMock).not.toHaveBeenCalled()
    expect(likeCreateManyMock).toHaveBeenCalledTimes(1)
  })

  it('isLike=true likes via createMany(skipDuplicates) inside the transaction, never deleting', async () => {
    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe(true)

    // 事务外的存在性探测 (check-then-act) 已移除, 无守卫的 create/delete 亦不再使用
    expect(likeFindUniqueMock).not.toHaveBeenCalled()
    expect(likeCreateMock).not.toHaveBeenCalled()
    expect(likeDeleteMock).not.toHaveBeenCalled()

    // 期望状态: 意图来自请求, 不先删一次看 count 再决定加还是减
    expect(likeDeleteManyMock).not.toHaveBeenCalled()
    expect(likeCreateManyMock).toHaveBeenCalledWith({
      data: { patch_rating_id: 5, user_id: 99 },
      skipDuplicates: true
    })
    expect(userUpdateMock).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { moemoepoint: { increment: 1 } }
    })
    // 被赞奖励在同一个事务里记一行流水, 排在余额语句之后
    expect(ledgerCreateManyMock.mock.calls).toEqual([
      [{ data: [{ user_id: 1, delta: 1, reason: 'like_received' }] }]
    ])
    expect(userUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(
      ledgerCreateManyMock.mock.invocationCallOrder[0]
    )
    expect(createDedupMessageMock).toHaveBeenCalledWith(
      {
        type: 'like',
        content: '赞了您的评价：很好玩',
        sender_id: 99,
        recipient_id: 1,
        link: RATING_LINK
      },
      transactionClient
    )
    // 通知随事务落库后才失效作者未读缓存 (L-01): 事务内失效会被并发读回填旧值
    expect(invalidateUnreadMock).toHaveBeenCalledWith(1)
    expect(userUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(
      invalidateUnreadMock.mock.invocationCallOrder[0]
    )
  })

  it('isLike=false unlikes via deleteMany without issuing a create', async () => {
    parsePutBodyMock.mockResolvedValue({ ratingId: 5, isLike: false })
    likeDeleteManyMock.mockResolvedValue({ count: 1 })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe(false)

    expect(likeCreateManyMock).not.toHaveBeenCalled()
    expect(createDedupMessageMock).not.toHaveBeenCalled()
    expect(messageDeleteManyMock).toHaveBeenCalledWith({
      where: {
        type: 'like',
        sender_id: 99,
        recipient_id: 1,
        link: RATING_LINK
      }
    })
    expect(userUpdateMock).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { moemoepoint: { increment: -1 } }
    })
    // 近期那行「被点赞」被抵消, 不再另记一行 (规则见 server/points/__tests__/account.test.ts)
    expect(ledgerDeleteMock).toHaveBeenCalledTimes(1)
    expect(ledgerCreateManyMock).not.toHaveBeenCalled()
    // 取消点赞删除通知同样改变作者未读状态, 亦须失效
    expect(invalidateUnreadMock).toHaveBeenCalledWith(1)
  })

  // 重试、陈旧按钮、另一个标签页发来的同一意图: 已处于目标状态, count 为 0, 通知与萌萌点都不动
  it('isLike=true when already liked is a no-op: no notice, no point, still answers true', async () => {
    likeCreateManyMock.mockResolvedValue({ count: 0 })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe(true)
    expect(likeDeleteManyMock).not.toHaveBeenCalled()
    expect(createDedupMessageMock).not.toHaveBeenCalled()
    expect(userUpdateMock).not.toHaveBeenCalled()
    expect(ledgerCreateManyMock).not.toHaveBeenCalled()
    // 提交后的失效不按 count 门控, 多一次 DEL 无害
    expect(invalidateUnreadMock).toHaveBeenCalledWith(1)
  })

  // D09-01: 陈旧按钮把「已取消」再发一次, 不会扣作者第二次萌萌点
  it('isLike=false when not liked is a no-op: nothing created, no notice touched, no point', async () => {
    parsePutBodyMock.mockResolvedValue({ ratingId: 5, isLike: false })
    likeDeleteManyMock.mockResolvedValue({ count: 0 })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe(false)
    expect(likeCreateManyMock).not.toHaveBeenCalled()
    expect(createDedupMessageMock).not.toHaveBeenCalled()
    expect(messageDeleteManyMock).not.toHaveBeenCalled()
    expect(userUpdateMock).not.toHaveBeenCalled()
    expect(ledgerCreateManyMock).not.toHaveBeenCalled()
  })

  // 上线前打开的旧页面不带 isLike: 按路由声明的 schema 校验, 回中文提示, 不碰会话也不写库
  it('rejects a body without isLike before authenticating or writing', async () => {
    parsePutBodyMock.mockImplementation(
      async (_req: unknown, schema: z.ZodType) => {
        const result = schema.safeParse({ ratingId: 5 })
        return result.success ? result.data : result.error.issues[0].message
      }
    )

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('页面已更新, 请刷新后重试')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('returns a business message when the rating vanishes concurrently (P2003)', async () => {
    transactionMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('FK violation', {
        code: 'P2003',
        clientVersion: 'test'
      })
    )

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('评价不存在')
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  it('rethrows non-P2003 transaction failures', async () => {
    transactionMock.mockRejectedValue(new Error('connection reset'))

    await expect(PUT(mockRequest)).rejects.toThrow('connection reset')
  })
})
