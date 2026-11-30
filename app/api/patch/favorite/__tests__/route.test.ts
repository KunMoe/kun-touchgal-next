import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as z from 'zod'
import { Prisma } from '~/prisma/generated/prisma/client'

const {
  parsePutBodyMock,
  verifyHeaderCookieMock,
  patchFindUniqueMock,
  folderFindUniqueMock,
  relationFindUniqueMock,
  relationFindFirstMock,
  relationDeleteMock,
  relationCreateMock,
  relationDeleteManyMock,
  relationCreateManyMock,
  messageDeleteManyMock,
  executeRawMock,
  queryRawMock,
  transactionMock,
  createDedupMessageMock,
  invalidateFavoriteCacheMock,
  invalidateContentCacheMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  parsePutBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  patchFindUniqueMock: vi.fn(),
  folderFindUniqueMock: vi.fn(),
  relationFindUniqueMock: vi.fn(),
  relationFindFirstMock: vi.fn(),
  relationDeleteMock: vi.fn(),
  relationCreateMock: vi.fn(),
  relationDeleteManyMock: vi.fn(),
  relationCreateManyMock: vi.fn(),
  messageDeleteManyMock: vi.fn(),
  executeRawMock: vi.fn(),
  queryRawMock: vi.fn(),
  transactionMock: vi.fn(),
  createDedupMessageMock: vi.fn(),
  invalidateFavoriteCacheMock: vi.fn(),
  invalidateContentCacheMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
}))

const events: string[] = []

const transactionClient = {
  $executeRaw: executeRawMock,
  $queryRaw: queryRawMock,
  user_patch_favorite_folder_relation: {
    deleteMany: relationDeleteManyMock,
    createMany: relationCreateManyMock,
    findFirst: relationFindFirstMock,
    delete: relationDeleteMock,
    create: relationCreateMock
  },
  user_message: {
    deleteMany: messageDeleteManyMock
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

vi.mock('~/app/api/utils/message', () => ({
  createDedupMessage: createDedupMessageMock
}))

vi.mock('~/app/api/patch/cache', () => ({
  invalidatePatchFavoriteCache: invalidateFavoriteCacheMock,
  invalidatePatchContentCache: invalidateContentCacheMock
}))

vi.mock('~/app/api/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch: { findUnique: patchFindUniqueMock },
    user_patch_favorite_folder: { findUnique: folderFindUniqueMock },
    user_patch_favorite_folder_relation: {
      findUnique: relationFindUniqueMock
    },
    $transaction: transactionMock
  }
}))

import { PUT } from '~/app/api/patch/favorite/route'

const mockRequest = new Request('http://localhost') as unknown as Parameters<
  typeof PUT
>[0]

beforeEach(() => {
  vi.clearAllMocks()
  events.length = 0
  parsePutBodyMock.mockResolvedValue({ patchId: 7, folderId: 3, isAdd: true })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99 })
  patchFindUniqueMock.mockResolvedValue({
    user_id: 1,
    name: 'Test Galgame',
    unique_id: 'kun123'
  })
  folderFindUniqueMock.mockResolvedValue({ user_id: 99, is_public: true })
  relationFindUniqueMock.mockResolvedValue(null)
  relationFindFirstMock.mockResolvedValue(null)
  executeRawMock.mockResolvedValue(1)
  queryRawMock.mockResolvedValue([{ id: 7 }])
  relationDeleteManyMock.mockResolvedValue({ count: 0 })
  relationCreateManyMock.mockResolvedValue({ count: 1 })
  createDedupMessageMock.mockResolvedValue(undefined)
  invalidateFavoriteCacheMock.mockResolvedValue(undefined)
  invalidateContentCacheMock.mockResolvedValue(undefined)
  invalidateUnreadMock.mockImplementation(async (uid: number) => {
    events.push(`invalidate-unread:${uid}`)
  })
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) => {
      events.push('transaction-start')
      const result = await callback(transactionClient)
      events.push('transaction-commit')
      return result
    }
  )
})

describe('PUT /api/patch/favorite', () => {
  it('isAdd=true adds via createMany(skipDuplicates) inside the transaction, never deleting', async () => {
    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toEqual({ added: true, isFavorite: true })

    expect(relationFindUniqueMock).not.toHaveBeenCalled()
    expect(relationFindFirstMock).not.toHaveBeenCalled()
    expect(relationDeleteMock).not.toHaveBeenCalled()
    expect(relationCreateMock).not.toHaveBeenCalled()

    // 期望状态: 意图来自请求, 不先删一次看 count 再决定加还是减
    expect(relationDeleteManyMock).not.toHaveBeenCalled()
    expect(relationCreateManyMock).toHaveBeenCalledWith({
      data: { folder_id: 3, patch_id: 7 },
      skipDuplicates: true
    })
    // 补丁作者未读缓存须在提交后失效 (L-01): 事务内失效会被并发读回填旧值
    expect(events).toEqual([
      'transaction-start',
      'transaction-commit',
      'invalidate-unread:1'
    ])
  })

  it('takes a (namespace, folderId) advisory lock before any relation access', async () => {
    await PUT(mockRequest)

    expect(executeRawMock).toHaveBeenCalledTimes(1)
    const [strings, ...values] = executeRawMock.mock.calls[0]
    expect(strings.join('')).toContain('pg_advisory_xact_lock')
    expect(strings.join('')).toContain('::int')
    // [收藏夹域, folderId]: 域号登记在 server/db/locks.ts 的 ADVISORY_DOMAIN, 与别的域不撞
    expect(values).toEqual([481003, 3])
    expect(executeRawMock.mock.invocationCallOrder[0]).toBeLessThan(
      relationCreateManyMock.mock.invocationCallOrder[0]
    )
  })

  // 取消收藏删掉关系行之后计数触发器要改 patch 行: 先对它取 KEY SHARE, 不拿着关系行去等
  // (LOCK_PROTOCOL 规则 P 的例外; 真库复现在 server/db/__tests__/lockOrder.db.test.ts 的 R6)
  it.each([true, false])(
    'pins the patch row with FOR KEY SHARE after the advisory lock and before the relation row (isAdd=%s)',
    async (isAdd) => {
      parsePutBodyMock.mockResolvedValue({ patchId: 7, folderId: 3, isAdd })
      const relationWrite = isAdd
        ? relationCreateManyMock
        : relationDeleteManyMock
      await PUT(mockRequest)

      expect(queryRawMock).toHaveBeenCalledTimes(1)
      const [strings, ...values] = queryRawMock.mock.calls[0]
      expect((strings as string[]).join('?').replace(/\s+/g, ' ').trim()).toBe(
        'SELECT id FROM patch WHERE id = ? FOR KEY SHARE'
      )
      expect(values).toEqual([7])
      expect(executeRawMock.mock.invocationCallOrder[0]).toBeLessThan(
        queryRawMock.mock.invocationCallOrder[0]
      )
      expect(queryRawMock.mock.invocationCallOrder[0]).toBeLessThan(
        relationWrite.mock.invocationCallOrder[0]
      )
    }
  )

  it('stops with the not-found message when the patch is gone under the pin', async () => {
    queryRawMock.mockResolvedValue([])

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('未找到 Galgame')

    expect(relationDeleteManyMock).not.toHaveBeenCalled()
    expect(relationCreateManyMock).not.toHaveBeenCalled()
    expect(messageDeleteManyMock).not.toHaveBeenCalled()
    expect(invalidateFavoriteCacheMock).not.toHaveBeenCalled()
  })

  it('isAdd=false removes via deleteMany without issuing a create', async () => {
    parsePutBodyMock.mockResolvedValue({
      patchId: 7,
      folderId: 3,
      isAdd: false
    })
    relationDeleteManyMock.mockResolvedValue({ count: 1 })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toEqual({
      added: false,
      isFavorite: false
    })
    expect(relationCreateManyMock).not.toHaveBeenCalled()
    // 聚合态按 (patch, 用户所有收藏夹) 回查, 而非只看被 toggle 的这一夹
    expect(relationFindFirstMock).toHaveBeenCalledWith({
      where: { patch_id: 7, folder: { user_id: 99 } },
      select: { id: true }
    })
  })

  it('keeps isFavorite=true when the patch remains in another folder after removal', async () => {
    parsePutBodyMock.mockResolvedValue({
      patchId: 7,
      folderId: 3,
      isAdd: false
    })
    relationDeleteManyMock.mockResolvedValue({ count: 1 })
    relationFindFirstMock.mockResolvedValue({ id: 42 })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toEqual({
      added: false,
      isFavorite: true
    })
  })

  it('cleans up the notification instead of sending one when removing', async () => {
    parsePutBodyMock.mockResolvedValue({
      patchId: 7,
      folderId: 3,
      isAdd: false
    })
    relationDeleteManyMock.mockResolvedValue({ count: 1 })

    await PUT(mockRequest)

    expect(createDedupMessageMock).not.toHaveBeenCalled()
    expect(messageDeleteManyMock).toHaveBeenCalledWith({
      where: {
        type: 'favorite',
        sender_id: 99,
        recipient_id: 1,
        link: '/kun123?folderId=3'
      }
    })
    // 删通知同样改变作者未读态, 取消收藏也要失效
    expect(invalidateUnreadMock).toHaveBeenCalledWith(1)
  })

  it('does not notify or invalidate the author when favoriting your own patch', async () => {
    patchFindUniqueMock.mockResolvedValue({
      user_id: 99,
      name: 'Test Galgame',
      unique_id: 'kun123'
    })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toEqual({ added: true, isFavorite: true })
    expect(createDedupMessageMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  // X02-01 / X04-08: 通知带着收藏者的身份, 私密收藏夹的收藏不能经它透露给作者
  it('does not notify the author when favoriting into a private folder', async () => {
    folderFindUniqueMock.mockResolvedValue({ user_id: 99, is_public: false })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toEqual({ added: true, isFavorite: true })
    expect(folderFindUniqueMock).toHaveBeenCalledWith({
      where: { id: 3 },
      select: { user_id: true, is_public: true }
    })
    expect(relationCreateManyMock).toHaveBeenCalled()
    expect(createDedupMessageMock).not.toHaveBeenCalled()
  })

  it('still cleans up the notification by link when removing from a private folder', async () => {
    folderFindUniqueMock.mockResolvedValue({ user_id: 99, is_public: false })
    parsePutBodyMock.mockResolvedValue({
      patchId: 7,
      folderId: 3,
      isAdd: false
    })
    relationDeleteManyMock.mockResolvedValue({ count: 1 })

    await PUT(mockRequest)

    // 收藏时还是公开、之后才改成私密的收藏夹, 当初发出的通知要照样清掉
    expect(messageDeleteManyMock).toHaveBeenCalledWith({
      where: {
        type: 'favorite',
        sender_id: 99,
        recipient_id: 1,
        link: '/kun123?folderId=3'
      }
    })
  })

  it('threads the transaction client into createDedupMessage', async () => {
    await PUT(mockRequest)

    expect(createDedupMessageMock).toHaveBeenCalledWith(
      {
        type: 'favorite',
        content: 'Test Galgame',
        sender_id: 99,
        recipient_id: 1,
        link: '/kun123?folderId=3'
      },
      transactionClient
    )
  })

  // 重试、另一个标签页、陈旧列表发来的同一意图: 关系已在 / 已不在, count 为 0, 不碰通知
  it('isAdd=true on a patch already in the folder is a no-op: no notification, same answer', async () => {
    relationCreateManyMock.mockResolvedValue({ count: 0 })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toEqual({ added: true, isFavorite: true })
    expect(relationDeleteManyMock).not.toHaveBeenCalled()
    expect(createDedupMessageMock).not.toHaveBeenCalled()
    expect(messageDeleteManyMock).not.toHaveBeenCalled()
    // 提交后的失效不按 count 门控, 多一次 DEL 无害
    expect(invalidateUnreadMock).toHaveBeenCalledWith(1)
  })

  it('isAdd=false on a patch not in the folder is a no-op: no re-add, no notice touched, still reports the cross-folder state', async () => {
    parsePutBodyMock.mockResolvedValue({
      patchId: 7,
      folderId: 3,
      isAdd: false
    })
    relationFindFirstMock.mockResolvedValue({ id: 42 })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toEqual({
      added: false,
      isFavorite: true
    })
    // P01-05 / P29-05: 陈旧列表上点「移除」不会把作品加回去、也不会给作者补发通知
    expect(relationCreateManyMock).not.toHaveBeenCalled()
    expect(createDedupMessageMock).not.toHaveBeenCalled()
    expect(messageDeleteManyMock).not.toHaveBeenCalled()
    expect(relationFindFirstMock).toHaveBeenCalledWith({
      where: { patch_id: 7, folder: { user_id: 99 } },
      select: { id: true }
    })
  })

  // 上线前打开的旧页面不带 isAdd: 按路由声明的 schema 校验, 回中文提示, 不碰会话也不写库
  it('rejects a body without isAdd before authenticating or writing', async () => {
    parsePutBodyMock.mockImplementation(
      async (_req: unknown, schema: z.ZodType) => {
        const result = schema.safeParse({ patchId: 7, folderId: 3 })
        return result.success ? result.data : result.error.issues[0].message
      }
    )

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('页面已更新, 请刷新后重试')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('returns a friendly message when the folder vanishes concurrently (P2003)', async () => {
    transactionMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('FK violation', {
        code: 'P2003',
        clientVersion: 'test'
      })
    )

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('收藏失败, 请重试')
    expect(invalidateFavoriteCacheMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })
})
