import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as z from 'zod'
import { Prisma } from '~/prisma/generated/prisma/client'

const {
  parsePutBodyMock,
  verifyHeaderCookieMock,
  resourceFindUniqueMock,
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
  invalidateResourceListCacheMock,
  invalidatePatchResourceDetailCacheMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  parsePutBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  resourceFindUniqueMock: vi.fn(),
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
  invalidateResourceListCacheMock: vi.fn(),
  invalidatePatchResourceDetailCacheMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
}))

const transactionClient = {
  $executeRaw: executeRawMock,
  user_patch_resource_like_relation: {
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

vi.mock('~/server/resource/cache', () => ({
  invalidateResourceListCache: invalidateResourceListCacheMock
}))

vi.mock('~/server/patch/resource/cache', () => ({
  invalidatePatchResourceDetailCache: invalidatePatchResourceDetailCacheMock
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch_resource: { findUnique: resourceFindUniqueMock },
    user_patch_resource_like_relation: { findUnique: likeFindUniqueMock },
    $transaction: transactionMock
  }
}))

import { PUT } from '~/app/api/patch/resource/like/route'

const mockRequest = new Request('http://localhost') as unknown as Parameters<
  typeof PUT
>[0]

const RESOURCE_LINK = '/kun123?tab=resources&resourceId=6'
// T55 之前写入的通知带着点赞时资源所在的分区
const LEGACY_RESOURCE_LINKS = [
  '/kun123?tab=resources&resourceSection=galgame&resourceId=6',
  '/kun123?tab=resources&resourceSection=patch&resourceId=6'
]

// 按 deleteMany 的 where 能不能删到库里这一行: 只解释这条路由用到的等值与 { in }
const wouldDelete = (
  where: Record<string, unknown>,
  row: Record<string, unknown>
) =>
  Object.entries(where).every(([key, condition]) =>
    typeof condition === 'object' && condition !== null && 'in' in condition
      ? (condition as { in: unknown[] }).in.includes(row[key])
      : condition === row[key]
  )

beforeEach(() => {
  vi.clearAllMocks()
  parsePutBodyMock.mockResolvedValue({ resourceId: 6, isLike: true })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99 })
  resourceFindUniqueMock.mockResolvedValue({
    id: 6,
    user_id: 1,
    status: 0,
    section: 'patch',
    patch_id: 10,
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
  invalidateResourceListCacheMock.mockResolvedValue(undefined)
  invalidatePatchResourceDetailCacheMock.mockResolvedValue(undefined)
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) =>
      callback(transactionClient)
  )
})

describe('PUT /api/patch/resource/like', () => {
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
      data: { user_id: 99, resource_id: 6 },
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
        content: '赞了您在「Test Galgame」下发布的资源',
        sender_id: 99,
        recipient_id: 1,
        link: RESOURCE_LINK
      },
      transactionClient
    )
    // 详情缓存内嵌 likeCount 且按 patch 分片失效, 不再靠全站 stats 版本覆盖
    expect(invalidatePatchResourceDetailCacheMock).toHaveBeenCalledWith(10)
    // 点赞不失效资源列表: 按点赞数排序的那一类只靠 TTL
    expect(invalidateResourceListCacheMock).not.toHaveBeenCalled()
    // 通知随事务落库后才失效作者未读缓存 (L-01): 事务内失效会被并发读回填旧值
    expect(invalidateUnreadMock).toHaveBeenCalledWith(1)
    expect(userUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(
      invalidateUnreadMock.mock.invocationCallOrder[0]
    )
  })

  it('isLike=false unlikes via deleteMany without issuing a create', async () => {
    parsePutBodyMock.mockResolvedValue({ resourceId: 6, isLike: false })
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
        link: { in: [RESOURCE_LINK, ...LEGACY_RESOURCE_LINKS] }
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

  // 通知里的分区是点赞那一刻的值, 资源之后可以改分区 (X04-09): 按现在的分区拼出来的链接
  // 认不出它, 赞取消了通知还在, 再点一次赞又多出一条
  it('isLike=false still deletes the notice of a like given before the resource changed section', async () => {
    parsePutBodyMock.mockResolvedValue({ resourceId: 6, isLike: false })
    likeDeleteManyMock.mockResolvedValue({ count: 1 })
    resourceFindUniqueMock.mockResolvedValue({
      id: 6,
      user_id: 1,
      status: 0,
      section: 'galgame',
      patch_id: 10,
      patch: { unique_id: 'kun123', name: 'Test Galgame' }
    })

    await PUT(mockRequest)

    const [{ where }] = messageDeleteManyMock.mock.calls[0]
    const storedNotice = {
      type: 'like',
      sender_id: 99,
      recipient_id: 1,
      link: '/kun123?tab=resources&resourceSection=patch&resourceId=6'
    }
    expect(wouldDelete(where, storedNotice)).toBe(true)
    expect(wouldDelete(where, { ...storedNotice, link: RESOURCE_LINK })).toBe(
      true
    )
    // 别的资源、别人点的赞不受牵连
    expect(
      wouldDelete(where, {
        ...storedNotice,
        link: '/kun123?tab=resources&resourceSection=patch&resourceId=60'
      })
    ).toBe(false)
    expect(wouldDelete(where, { ...storedNotice, sender_id: 98 })).toBe(false)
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
    expect(invalidatePatchResourceDetailCacheMock).toHaveBeenCalledWith(10)
  })

  // D09-01: 陈旧按钮把「已取消」再发一次, 不会扣作者第二次萌萌点
  it('isLike=false when not liked is a no-op: nothing created, no notice touched, no point', async () => {
    parsePutBodyMock.mockResolvedValue({ resourceId: 6, isLike: false })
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
        const result = schema.safeParse({ resourceId: 6 })
        return result.success ? result.data : result.error.issues[0].message
      }
    )

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('页面已更新, 请刷新后重试')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('returns a business message when the resource vanishes concurrently (P2003)', async () => {
    transactionMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('FK violation', {
        code: 'P2003',
        clientVersion: 'test'
      })
    )

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('未找到资源')
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
    expect(invalidateResourceListCacheMock).not.toHaveBeenCalled()
    expect(invalidatePatchResourceDetailCacheMock).not.toHaveBeenCalled()
  })

  it('rethrows non-P2003 transaction failures', async () => {
    transactionMock.mockRejectedValue(new Error('connection reset'))

    await expect(PUT(mockRequest)).rejects.toThrow('connection reset')
  })
})
