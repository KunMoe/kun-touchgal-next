import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  kunParsePostBodyMock,
  kunParseDeleteQueryMock,
  verifyHeaderCookieMock,
  findFirstMock,
  findUniqueMock,
  transactionMock,
  createBlacklistMock,
  deleteBlacklistMock,
  createAdminLogMock
} = vi.hoisted(() => ({
  kunParsePostBodyMock: vi.fn(),
  kunParseDeleteQueryMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  findFirstMock: vi.fn(),
  findUniqueMock: vi.fn(),
  transactionMock: vi.fn(),
  createBlacklistMock: vi.fn(),
  deleteBlacklistMock: vi.fn(),
  createAdminLogMock: vi.fn()
}))

const transactionClient = {
  moderation_blacklist: {
    create: createBlacklistMock,
    delete: deleteBlacklistMock
  },
  admin_log: { create: createAdminLogMock }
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
  kunParsePostBody: kunParsePostBodyMock,
  kunParseDeleteQuery: kunParseDeleteQueryMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    moderation_blacklist: {
      findFirst: findFirstMock,
      findUnique: findUniqueMock
    },
    $transaction: transactionMock
  }
}))

import { DELETE, POST } from '~/app/api/admin/moderation/blacklist/route'

const request = (method: string) =>
  new Request('http://localhost/api/admin/moderation/blacklist', {
    method
  }) as unknown as Parameters<typeof POST>[0]

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99, role: 4, name: 'admin' })
  createBlacklistMock.mockResolvedValue({})
  deleteBlacklistMock.mockResolvedValue({})
  createAdminLogMock.mockResolvedValue({})
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) =>
      callback(transactionClient)
  )
})

describe('POST /api/admin/moderation/blacklist', () => {
  it('在同一事务里添加模式并记审计', async () => {
    kunParsePostBodyMock.mockResolvedValue({
      pattern: 'spam',
      contentTypes: ['comment', 'rating']
    })
    findFirstMock.mockResolvedValue(null)

    const response = await POST(request('POST'))

    await expect(response.json()).resolves.toEqual({})
    expect(createBlacklistMock).toHaveBeenCalledExactlyOnceWith({
      data: {
        pattern: 'spam',
        content_types: ['comment', 'rating'],
        user_id: 99
      }
    })
    expect(createAdminLogMock).toHaveBeenCalledExactlyOnceWith({
      data: {
        type: 'create',
        user_id: 99,
        actor_name: 'admin',
        content: '管理员添加了审核黑名单模式: spam (生效类型: 评论/评价)'
      }
    })
  })
})

describe('DELETE /api/admin/moderation/blacklist', () => {
  it('在同一事务里删除模式并记审计', async () => {
    kunParseDeleteQueryMock.mockResolvedValue({ blacklistId: 3 })
    findUniqueMock.mockResolvedValue({ id: 3, pattern: 'spam' })

    const response = await DELETE(request('DELETE'))

    await expect(response.json()).resolves.toEqual({})
    expect(deleteBlacklistMock).toHaveBeenCalledExactlyOnceWith({
      where: { id: 3 }
    })
    expect(createAdminLogMock).toHaveBeenCalledExactlyOnceWith({
      data: {
        type: 'delete',
        user_id: 99,
        actor_name: 'admin',
        content: '管理员删除了审核黑名单模式: spam'
      }
    })
  })
})
