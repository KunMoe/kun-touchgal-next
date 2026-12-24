import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const {
  verifyHeaderCookieMock,
  findGameMock,
  createFeedbackMock,
  createMessageMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  findGameMock: vi.fn(),
  createFeedbackMock: vi.fn(),
  createMessageMock: vi.fn()
}))

// 路由声明了频率预算: 不 mock 的话会去连真实 Redis (连上就写计数, 连不上就放行), 都不该在单测里发生
vi.mock('~/server/abuse/budget', () => ({
  kunAbuseGate: vi.fn(async () => null)
}))
vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { first: findGameMock },
    user_feedback: { create: createFeedbackMock }
  })
)

// 反馈不再写进站内信表
vi.mock('~/server/message/message', () => ({
  createMessage: createMessageMock
}))

import { POST } from '~/app/api/game/feedback/route'

const post = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost/api/game/feedback', {
    method: 'POST',
    body: JSON.stringify(body)
  })

describe('POST /api/game/feedback', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7, role: 1, name: 'kun' })
    findGameMock.mockResolvedValue({ id: 100 })
    createFeedbackMock.mockResolvedValue({ id: 1 })
  })

  // P06-04: 从请求体到库, 正文一个字符都不变 (空行、首尾空白), 也不再与游戏名拼在一起
  it('反馈人取自会话, 游戏与正文分列写入工单表, 正文原样', async () => {
    const content = '  下载链接失效\n\n补充: 第二个链接也失效\n\n\n谢谢  '

    const response = await POST(post({ gameId: 100, content, uid: 8 }))

    await expect(response.json()).resolves.toEqual({})
    expect(createFeedbackMock).toHaveBeenCalledWith({
      data: { user_id: 7, game_id: 100, content }
    })
    expect(createMessageMock).not.toHaveBeenCalled()
  })

  it('Galgame 不存在: 回 未找到 Galgame, 不写入', async () => {
    findGameMock.mockResolvedValue(null)

    const response = await POST(
      post({ gameId: 100, content: '下载链接已经失效了啊啊' })
    )

    await expect(response.json()).resolves.toBe('未找到 Galgame')
    expect(createFeedbackMock).not.toHaveBeenCalled()
  })

  it('未登录时不查库', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    const response = await POST(
      post({ gameId: 100, content: '下载链接已经失效了啊啊' })
    )

    await expect(response.json()).resolves.toBe('用户未登录')
    expect(findGameMock).not.toHaveBeenCalled()
    expect(createFeedbackMock).not.toHaveBeenCalled()
  })
})
