import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as z from 'zod'
import { Prisma } from '~/prisma/generated/prisma/client'

const {
  parsePutBodyMock,
  verifyHeaderCookieMock,
  commentFindUniqueMock,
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
  queryRawMock,
  transactionMock,
  createDedupMessageMock,
  invalidateUserSessionMock,
  invalidateUnreadMock,
  invalidateCommentCacheMock
} = vi.hoisted(() => ({
  parsePutBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  commentFindUniqueMock: vi.fn(),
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
  queryRawMock: vi.fn(),
  transactionMock: vi.fn(),
  createDedupMessageMock: vi.fn(),
  invalidateUserSessionMock: vi.fn(),
  invalidateUnreadMock: vi.fn(),
  invalidateCommentCacheMock: vi.fn()
}))

const transactionClient = {
  $executeRaw: executeRawMock,
  $queryRaw: queryRawMock,
  user_patch_comment_like_relation: {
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

vi.mock('~/server/patch/comment/cache', () => ({
  invalidatePatchCommentCache: invalidateCommentCacheMock
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch_comment: { findUnique: commentFindUniqueMock },
    user_patch_comment_like_relation: { findUnique: likeFindUniqueMock },
    $transaction: transactionMock
  }
}))

import { PUT } from '~/app/api/patch/comment/like/route'
import { KUN_MARKDOWN_PROFILES } from '~/server/render/profiles'

const mockRequest = new Request('http://localhost') as unknown as Parameters<
  typeof PUT
>[0]

const COMMENT_LINK = '/kun123?tab=comments&commentId=8'

beforeEach(() => {
  vi.clearAllMocks()
  parsePutBodyMock.mockResolvedValue({ commentId: 8, isLike: true })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99 })
  commentFindUniqueMock.mockResolvedValue({
    id: 8,
    user_id: 1,
    status: 0,
    content: '说得好',
    resource_id: null,
    patch_id: 7,
    patch: { unique_id: 'kun123' }
  })
  executeRawMock.mockResolvedValue(1)
  queryRawMock.mockResolvedValue([{ id: 8 }])
  likeDeleteManyMock.mockResolvedValue({ count: 0 })
  likeCreateManyMock.mockResolvedValue({ count: 1 })
  messageDeleteManyMock.mockResolvedValue({ count: 1 })
  userUpdateMock.mockResolvedValue({})
  ledgerCreateManyMock.mockResolvedValue({ count: 1 })
  ledgerFindFirstMock.mockResolvedValue({ id: 31, created: new Date() })
  createDedupMessageMock.mockResolvedValue(undefined)
  invalidateUserSessionMock.mockResolvedValue(undefined)
  invalidateUnreadMock.mockResolvedValue(undefined)
  invalidateCommentCacheMock.mockResolvedValue(undefined)
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) =>
      callback(transactionClient)
  )
})

describe('PUT /api/patch/comment/like', () => {
  // 481004 通告锁已退役 (server/db/locks.ts 的 RETIRED_ADVISORY_DOMAIN): 同一 (用户, 目标) 的
  // 并发请求由点赞表的唯一约束排队, 真库契约在 app/api/patch/__tests__/like.db.test.ts
  it('takes no advisory lock', async () => {
    await PUT(mockRequest)

    expect(executeRawMock).not.toHaveBeenCalled()
    expect(likeCreateManyMock).toHaveBeenCalledTimes(1)
  })

  // 点赞行与这条赞的站内信挂在评论下面: 先对评论行取 KEY SHARE, 与拿着评论行的删除排队
  // (LOCK_PROTOCOL 规则 K; 真库复现在 server/db/__tests__/lockOrder.db.test.ts 的 R10)
  it.each([true, false])(
    'pins the comment row with FOR KEY SHARE before the like row (isLike=%s)',
    async (isLike) => {
      parsePutBodyMock.mockResolvedValue({ commentId: 8, isLike })
      const likeWrite = isLike ? likeCreateManyMock : likeDeleteManyMock
      await PUT(mockRequest)

      expect(queryRawMock).toHaveBeenCalledTimes(1)
      const [strings, ...values] = queryRawMock.mock.calls[0]
      expect((strings as string[]).join('?').replace(/\s+/g, ' ').trim()).toBe(
        'SELECT id FROM patch_comment WHERE id = ? FOR KEY SHARE'
      )
      expect(values).toEqual([8])
      expect(queryRawMock.mock.invocationCallOrder[0]).toBeLessThan(
        likeWrite.mock.invocationCallOrder[0]
      )
    }
  )

  it('stops with the not-found message when the comment is gone under the pin', async () => {
    queryRawMock.mockResolvedValue([])

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('未找到评论')

    expect(likeDeleteManyMock).not.toHaveBeenCalled()
    expect(likeCreateManyMock).not.toHaveBeenCalled()
    expect(messageDeleteManyMock).not.toHaveBeenCalled()
    expect(userUpdateMock).not.toHaveBeenCalled()
    expect(ledgerCreateManyMock).not.toHaveBeenCalled()
    expect(invalidateCommentCacheMock).not.toHaveBeenCalled()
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
      data: { user_id: 99, comment_id: 8 },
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
        content: '赞了您的评论：说得好',
        sender_id: 99,
        recipient_id: 1,
        link: COMMENT_LINK
      },
      transactionClient
    )
    // 通知随事务落库后才失效作者未读缓存 (L-01): 事务内失效会被并发读回填旧值
    expect(invalidateUnreadMock).toHaveBeenCalledWith(1)
    expect(userUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(
      invalidateUnreadMock.mock.invocationCallOrder[0]
    )
    // 分页共享缓存内嵌 likeCount, 同样提交后失效, 否则与读路径叠加的 isLike 矛盾
    expect(invalidateCommentCacheMock).toHaveBeenCalledWith(7)
    expect(userUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(
      invalidateCommentCacheMock.mock.invocationCallOrder[0]
    )
  })

  it('isLike=false unlikes via deleteMany and still clears the legacy notification link', async () => {
    parsePutBodyMock.mockResolvedValue({ commentId: 8, isLike: false })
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
        OR: [
          { link: COMMENT_LINK },
          { link: '/kun123', content: '赞了您的评论：说得好' }
        ]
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
    // 取消点赞同样改变 likeCount
    expect(invalidateCommentCacheMock).toHaveBeenCalledWith(7)
  })

  // 通知里引用读者看到的文字; 早期只链到补丁页的通知当时存的是原文的前 107 个码元,
  // 取消点赞时照那时的写法认出来, 不能拿现在的显示文本去比
  it('notice quotes the display text while the legacy match keeps the raw slice', async () => {
    commentFindUniqueMock.mockResolvedValue({
      id: 8,
      user_id: 1,
      status: 0,
      content: '**说得好** [链接](https://a.example)',
      content_html:
        '<p><strong>说得好</strong> <a href="https://a.example">链接</a></p>',
      content_html_version: KUN_MARKDOWN_PROFILES.comment.version,
      resource_id: null,
      patch_id: 7,
      patch: { unique_id: 'kun123' }
    })

    await PUT(mockRequest)
    expect(createDedupMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({ content: '赞了您的评论：说得好 链接' }),
      transactionClient
    )

    parsePutBodyMock.mockResolvedValue({ commentId: 8, isLike: false })
    likeDeleteManyMock.mockResolvedValue({ count: 1 })
    await PUT(mockRequest)
    expect(messageDeleteManyMock).toHaveBeenCalledWith({
      where: expect.objectContaining({
        OR: [
          { link: COMMENT_LINK },
          {
            link: '/kun123',
            content: '赞了您的评论：**说得好** [链接](https://a.example)'
          }
        ]
      })
    })
  })

  it('notice excerpt is cut at 107 code points without splitting an emoji', async () => {
    const text = `${'字'.repeat(106)}😀尾`
    commentFindUniqueMock.mockResolvedValue({
      id: 8,
      user_id: 1,
      status: 0,
      content: text,
      content_html: `<p>${text}</p>`,
      content_html_version: KUN_MARKDOWN_PROFILES.comment.version,
      resource_id: null,
      patch_id: 7,
      patch: { unique_id: 'kun123' }
    })

    await PUT(mockRequest)
    expect(createDedupMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        content: `赞了您的评论：${'字'.repeat(106)}😀`
      }),
      transactionClient
    )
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
    expect(invalidateCommentCacheMock).toHaveBeenCalledWith(7)
  })

  // D09-01: 陈旧按钮把「已取消」再发一次, 不会扣作者第二次萌萌点
  it('isLike=false when not liked is a no-op: nothing created, no notice touched, no point', async () => {
    parsePutBodyMock.mockResolvedValue({ commentId: 8, isLike: false })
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
        const result = schema.safeParse({ commentId: 8 })
        return result.success ? result.data : result.error.issues[0].message
      }
    )

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('页面已更新, 请刷新后重试')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('returns a business message when the comment vanishes concurrently (P2003)', async () => {
    transactionMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('FK violation', {
        code: 'P2003',
        clientVersion: 'test'
      })
    )

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('未找到评论')
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
    // 点赞未落库, 不应白白跳变版本号压低命中率
    expect(invalidateCommentCacheMock).not.toHaveBeenCalled()
  })

  it('rethrows non-P2003 transaction failures', async () => {
    transactionMock.mockRejectedValue(new Error('connection reset'))

    await expect(PUT(mockRequest)).rejects.toThrow('connection reset')
  })
})
