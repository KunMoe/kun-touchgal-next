import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findPatchMock, createFeedbackMock, findManyMock, countMock } =
  vi.hoisted(() => ({
    findPatchMock: vi.fn(),
    createFeedbackMock: vi.fn(),
    findManyMock: vi.fn(),
    countMock: vi.fn()
  }))

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch: { findUnique: findPatchMock },
    user_feedback: {
      create: createFeedbackMock,
      findMany: findManyMock,
      count: countMock
    }
  }
}))

import { listFeedback, submitFeedback } from '~/server/ticket/feedback'

beforeEach(() => {
  vi.resetAllMocks()
  findPatchMock.mockResolvedValue({ id: 100 })
  createFeedbackMock.mockResolvedValue({ id: 1 })
  findManyMock.mockResolvedValue([])
  countMock.mockResolvedValue(0)
})

describe('submitFeedback', () => {
  // P06-04: 正文曾与游戏名拼成一段文本, 处理时按最后一个空行反解, 带空行的正文只剩最后一段
  it('游戏与正文分列保存, 正文原样 (空行与首尾空白都在)', async () => {
    const content = '  下载链接失效\n\n补充: 第二个链接也失效\n\n\n谢谢  '

    await expect(
      submitFeedback({ uid: 7, patchId: 100, content })
    ).resolves.toEqual({})

    expect(findPatchMock).toHaveBeenCalledWith({
      where: { id: 100 },
      select: { id: true }
    })
    expect(createFeedbackMock).toHaveBeenCalledWith({
      data: { user_id: 7, patch_id: 100, content }
    })
  })

  it('游戏不存在: 回 未找到 Galgame, 不写入', async () => {
    findPatchMock.mockResolvedValue(null)

    await expect(
      submitFeedback({ uid: 7, patchId: 100, content: '下载链接失效了啊啊' })
    ).resolves.toBe('未找到 Galgame')
    expect(createFeedbackMock).not.toHaveBeenCalled()
  })
})

describe('listFeedback', () => {
  const created = new Date('2026-12-01T00:00:00.000Z')
  const user = { id: 7, name: 'kun', avatar: 'avatar.webp' }

  it('按 created 再按 id 倒序分页, 总数是全部反馈', async () => {
    countMock.mockResolvedValue(31)

    await expect(listFeedback({ page: 2, limit: 30 })).resolves.toEqual({
      feedbacks: [],
      total: 31
    })

    // 同毫秒并列行只按 created 排序时 skip/take 会跨页重复或丢失, 须带 id 决胜
    expect(findManyMock).toHaveBeenCalledWith({
      select: {
        id: true,
        content: true,
        status: true,
        handler_reply: true,
        created: true,
        user: { select: { id: true, name: true, avatar: true } },
        patch: { select: { unique_id: true, name: true } }
      },
      orderBy: [{ created: 'desc' }, { id: 'desc' }],
      skip: 30,
      take: 30
    })
    expect(countMock).toHaveBeenCalledWith()
  })

  // 游戏删除后外键置空: 反馈保留, 管理端显示「游戏已删除」
  it('DTO: handler_reply 出为 reply, 游戏出为 { uniqueId, name } 或 null', async () => {
    findManyMock.mockResolvedValue([
      {
        id: 2,
        content: '第一段\n\n第二段',
        status: 'handled',
        handler_reply: '已更换链接',
        created,
        user,
        patch: { unique_id: 'abcd1234', name: '测试游戏' }
      },
      {
        id: 1,
        content: '游戏已经删了',
        status: 'open',
        handler_reply: '',
        created,
        user,
        patch: null
      }
    ])
    countMock.mockResolvedValue(2)

    await expect(listFeedback({ page: 1, limit: 30 })).resolves.toEqual({
      feedbacks: [
        {
          id: 2,
          content: '第一段\n\n第二段',
          status: 'handled',
          reply: '已更换链接',
          user,
          patch: { uniqueId: 'abcd1234', name: '测试游戏' },
          created: created.toISOString()
        },
        {
          id: 1,
          content: '游戏已经删了',
          status: 'open',
          reply: '',
          user,
          patch: null,
          created: created.toISOString()
        }
      ],
      total: 2
    })
  })
})
