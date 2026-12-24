import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import { NextRequest } from 'next/server'

const {
  verifyHeaderCookieMock,
  findFeedbackMock,
  transactionMock,
  gateMock,
  createMessageMock,
  createLogMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  findFeedbackMock: vi.fn(),
  transactionMock: vi.fn(),
  gateMock: vi.fn(),
  createMessageMock: vi.fn(),
  createLogMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
}))

const transactionClient = {
  user_feedback: { updateAndCount: gateMock },
  admin_log: { create: createLogMock }
}

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user_feedback: { first: findFeedbackMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/message/message', () => ({
  createMessage: createMessageMock
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))

import { POST } from '~/app/api/admin/feedback/handle/route'

const NOW = new Date('2026-12-07T12:00:00.000Z')
const REPORTER = 7

const post = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost/api/admin/feedback/handle', {
    method: 'POST',
    body: JSON.stringify(body)
  })

const notice = (quoted: string, reply: string) =>
  `您的反馈已处理\n\n反馈内容：${quoted}\n处理回复：${reply}`

// 事务的开始与提交、事务里的每条语句、提交之后的副作用按发生的先后记下来
const events: string[] = []
const record =
  (name: string, result: unknown) =>
  async (...args: unknown[]) => {
    events.push(
      typeof args[0] === 'number' ? `${name}:${args[0] as number}` : name
    )
    return result
  }
const txStatements = () =>
  events.slice(events.indexOf('tx:begin') + 1, events.indexOf('tx:commit'))
const afterCommit = () => events.slice(events.indexOf('tx:commit') + 1)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.resetAllMocks()
  events.length = 0
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99, role: 4, name: 'root' })
  findFeedbackMock.mockResolvedValue({
    user_id: REPORTER,
    content: '下载链接失效'
  })
  gateMock.mockImplementation(record('user_feedback.updateAndCount', 1))
  createMessageMock.mockImplementation(record('createMessage', {}))
  createLogMock.mockImplementation(record('admin_log.create', {}))
  invalidateUnreadMock.mockImplementation(record('invalidateUnread', undefined))
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) => {
      events.push('tx:begin')
      const result = await callback(transactionClient)
      events.push('tx:commit')
      return result
    }
  )
})

afterEach(() => {
  vi.useRealTimers()
})

describe('POST /api/admin/feedback/handle', () => {
  it('处理还没处理的反馈: 闸门在先并记下回复, 通知反馈人, 提交后失效未读', async () => {
    const response = await POST(post({ feedbackId: 1, content: '已更换链接' }))

    await expect(response.json()).resolves.toEqual({})
    expect(findFeedbackMock).toHaveBeenCalledWith({
      where: { id: 1 },
      select: { user_id: true, content: true }
    })
    // 幂等闸门: 事务的第一条语句, 只有还没处理的反馈命中; 回复、处理人与处理时刻一起写下
    expect(txStatements()[0]).toBe('user_feedback.updateAndCount')
    expect(gateMock).toHaveBeenCalledWith({
      where: { id: 1, status: 'open' },
      data: {
        status: 'handled',
        handler_reply: '已更换链接',
        handler_id: 99,
        handled_at: NOW
      }
    })
    expect(createMessageMock).toHaveBeenCalledWith(
      {
        type: 'feedback',
        content: notice('下载链接失效', '已更换链接'),
        recipient_id: REPORTER,
        link: '/'
      },
      kunTxDouble(transactionClient)
    )
    expect(afterCommit()).toEqual([`invalidateUnread:${REPORTER}`])
  })

  // 审计写在事务客户端上: 与结案、通知一起提交
  it('处理成功记一条审计: 操作者、反馈与回复', async () => {
    await POST(post({ feedbackId: 1, content: '已更换链接' }))

    expect(createLogMock.mock.calls).toEqual([
      [
        {
          data: {
            type: 'update',
            user_id: 99,
            actor_name: 'root',
            content:
              '管理员 root 处理了一条反馈 (反馈 ID: 1, 用户 ID: 7)\n处理回复: 已更换链接'
          }
        }
      ]
    ])
    expect(txStatements()).toHaveLength(3)
  })

  // P06-04: 旧实现从拼接的文本里按最后一个空行切出正文, 带空行的反馈只引用了最后一段
  it('通知原样引用存下的正文: 空行之前的段落都在', async () => {
    findFeedbackMock.mockResolvedValue({
      user_id: REPORTER,
      content: '下载链接失效\n\n补充: 第二个链接也失效\n\n谢谢'
    })

    await POST(post({ feedbackId: 1, content: '已更换链接' }))

    expect(createMessageMock.mock.calls[0][0].content).toBe(
      notice('下载链接失效\n\n补充: 第二个链接也失效\n\n谢谢', '已更换链接')
    )
  })

  // 按码点截: 截在代理对中间会留下孤立代理, 整条通知就写不进库
  it('正文过长时只引用前 200 个字符 (码点)', async () => {
    findFeedbackMock.mockResolvedValue({
      user_id: REPORTER,
      content: `${'😀'.repeat(150)}${'a'.repeat(100)}`
    })

    await POST(post({ feedbackId: 1, content: '已更换链接' }))

    expect(createMessageMock.mock.calls[0][0].content).toBe(
      notice(`${'😀'.repeat(150)}${'a'.repeat(50)}`, '已更换链接')
    )
  })

  // 反馈人取自反馈行: 请求里带的 uid 不起作用
  it('反馈人取自反馈行, 不由请求给出', async () => {
    const response = await POST(
      post({ feedbackId: 1, content: '已更换链接', uid: 8 })
    )

    await expect(response.json()).resolves.toEqual({})
    expect(createMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({ recipient_id: REPORTER }),
      kunTxDouble(transactionClient)
    )
    expect(afterCommit()).toEqual([`invalidateUnread:${REPORTER}`])
  })

  it('审计写不进去: 整个处理回滚 (异常原样抛出), 不失效未读缓存', async () => {
    createLogMock.mockRejectedValue(new Error('insert failed'))

    await expect(
      POST(post({ feedbackId: 1, content: '已更换链接' }))
    ).rejects.toThrow('insert failed')
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  it('反馈不存在: 回 未找到该反馈, 不开事务', async () => {
    findFeedbackMock.mockResolvedValue(null)

    const response = await POST(post({ feedbackId: 1, content: '已更换链接' }))

    await expect(response.json()).resolves.toBe('未找到该反馈')
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('闸门命中 0 行: 视为已处理, 不重复通知、不审计、不失效', async () => {
    gateMock.mockImplementation(record('user_feedback.updateAndCount', 0))

    const response = await POST(post({ feedbackId: 1, content: '已更换链接' }))

    await expect(response.json()).resolves.toBe('该反馈已被处理')
    expect(createMessageMock).not.toHaveBeenCalled()
    expect(createLogMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  // 存下的回复就是管理员写的 (空串), 默认文案只用于展示
  it('回复为空: 存空串, 通知与审计里显示默认文案', async () => {
    const response = await POST(post({ feedbackId: 1, content: '' }))

    await expect(response.json()).resolves.toEqual({})
    expect(gateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ handler_reply: '' })
      })
    )
    expect(createMessageMock.mock.calls[0][0].content).toBe(
      notice('下载链接失效', '无处理留言')
    )
    expect(createLogMock.mock.calls[0][0].data.content).toContain(
      '处理回复: 无处理留言'
    )
  })
})
