import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  kunParsePutBodyMock,
  verifyHeaderCookieMock,
  findTaskMock,
  createAdminLogMock,
  applyVerdictMock
} = vi.hoisted(() => ({
  kunParsePutBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  findTaskMock: vi.fn(),
  createAdminLogMock: vi.fn(),
  applyVerdictMock: vi.fn()
}))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParsePutBody: kunParsePutBodyMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

// 没有 user: 操作者取自会话 (kunRoute 的 actor), 路由不再为拼文案重查 user, 重查即抛错
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    moderation_task: { first: findTaskMock },
    admin_log: { create: createAdminLogMock }
  })
)

vi.mock('~/server/moderation/apply', () => ({
  applyModerationVerdict: applyVerdictMock
}))

import { PUT } from '~/app/api/admin/moderation/review/route'

const request = new Request('http://localhost/api/admin/moderation/review', {
  method: 'PUT'
}) as unknown as Parameters<typeof PUT>[0]

const task = {
  id: 5,
  status: 'manual',
  verdict: null,
  content_type: 'comment',
  user_id: 7
}

beforeEach(() => {
  vi.resetAllMocks()
  kunParsePutBodyMock.mockResolvedValue({ taskId: 5, approve: false })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99, role: 4, name: 'admin' })
  findTaskMock.mockResolvedValue(task)
  applyVerdictMock.mockResolvedValue(true)
  createAdminLogMock.mockResolvedValue({})
})

describe('PUT /api/admin/moderation/review', () => {
  it('裁决生效之后记审计', async () => {
    const response = await PUT(request)

    await expect(response.json()).resolves.toEqual({})
    expect(applyVerdictMock).toHaveBeenCalledExactlyOnceWith({
      task,
      approved: false,
      rejectReason: '经人工复核为违规内容',
      model: 'admin',
      fromStatus: 'manual'
    })
    expect(createAdminLogMock).toHaveBeenCalledExactlyOnceWith({
      data: {
        type: 'update',
        user_id: 99,
        actor_name: 'admin',
        content:
          '管理员 admin 将审核任务 (ID: 5, 类型: comment, 用户 ID: 7) 改判为拒绝'
      }
    })
    expect(applyVerdictMock.mock.invocationCallOrder[0]).toBeLessThan(
      createAdminLogMock.mock.invocationCallOrder[0]
    )
  })
})
