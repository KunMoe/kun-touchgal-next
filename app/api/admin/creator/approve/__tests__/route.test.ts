import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import { NextRequest } from 'next/server'

const {
  verifyHeaderCookieMock,
  findApplicationMock,
  countResourcesMock,
  transactionMock,
  gateMock,
  updateUserMock,
  createAdminLogMock,
  createMessageMock,
  invalidateUserSessionMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  findApplicationMock: vi.fn(),
  countResourcesMock: vi.fn(),
  transactionMock: vi.fn(),
  gateMock: vi.fn(),
  updateUserMock: vi.fn(),
  createAdminLogMock: vi.fn(),
  createMessageMock: vi.fn(),
  invalidateUserSessionMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
}))

const transactionClient = {
  creator_application: { updateAndCount: gateMock },
  user: { updateAndCount: updateUserMock },
  admin_log: { create: createAdminLogMock }
}

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    creator_application: { first: findApplicationMock },
    game_resource: { count: countResourcesMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/message/message', () => ({
  createMessage: createMessageMock
}))

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: invalidateUserSessionMock
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))

import { PUT } from '~/app/api/admin/creator/approve/route'

const NOW = new Date('2026-12-07T12:00:00.000Z')
const APPLICANT = 7

const put = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost/api/admin/creator/approve', {
    method: 'PUT',
    body: JSON.stringify(body)
  })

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
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99, role: 4, name: 'admin' })
  findApplicationMock.mockResolvedValue({
    user_id: APPLICANT,
    user: { name: 'creator' }
  })
  countResourcesMock.mockResolvedValue(3)
  gateMock.mockImplementation(record('creator_application.updateAndCount', 1))
  updateUserMock.mockImplementation(record('user.updateAndCount', 1))
  createMessageMock.mockImplementation(record('createMessage', {}))
  createAdminLogMock.mockImplementation(record('admin_log.create', {}))
  invalidateUserSessionMock.mockImplementation(
    record('invalidateUserSession', undefined)
  )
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

describe('PUT /api/admin/creator/approve', () => {
  it('通过待处理的申请: 闸门在先, 提拔申请人、通知、审计, 提交后失效会话与未读', async () => {
    const response = await PUT(put({ applicationId: 1 }))

    await expect(response.json()).resolves.toEqual({})
    // 幂等闸门: 事务的第一条语句, 只有待处理的申请命中; 写下处理人与处理时刻
    expect(txStatements()[0]).toBe('creator_application.updateAndCount')
    expect(gateMock).toHaveBeenCalledWith({
      where: { id: 1, status: 'pending' },
      data: { status: 'approved', handler_id: 99, handled_at: NOW }
    })
    // 防降级 (#6): 只提升 role < 2 的用户, 在任管理员不受影响
    expect(updateUserMock).toHaveBeenCalledWith({
      where: { role: { lt: 2 }, id: APPLICANT },
      data: { role: 2 }
    })
    expect(createMessageMock).toHaveBeenCalledWith(
      {
        type: 'apply',
        content: '恭喜，您的创作者申请已通过！',
        recipient_id: APPLICANT,
        link: '/apply/success'
      },
      kunTxDouble(transactionClient)
    )
    expect(createAdminLogMock).toHaveBeenCalledWith({
      data: {
        type: 'approve',
        user_id: 99,
        actor_name: 'admin',
        content:
          '管理员 admin 同意了一位创作者申请\n\n创作者信息:\n用户名:creator\n已发布资源数:3'
      }
    })
    expect(txStatements()).toHaveLength(4)
    // 升权的收尾 (finishKunSecurityEvent: 只失效会话缓存, 不登出) 与未读失效都在提交之后
    expect(afterCommit()).toEqual([
      `invalidateUserSession:${APPLICANT}`,
      `invalidateUnread:${APPLICANT}`
    ])
  })

  // 申请人取自申请行: 请求里带的 uid 不起作用 (旧接口要求前端传 uid 再比对)
  it('申请人取自申请行, 不由请求给出', async () => {
    const response = await PUT(put({ applicationId: 1, uid: 8 }))

    await expect(response.json()).resolves.toEqual({})
    expect(findApplicationMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 1 } })
    )
    expect(updateUserMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: APPLICANT })
      })
    )
    expect(createMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({ recipient_id: APPLICANT }),
      kunTxDouble(transactionClient)
    )
    expect(events).not.toContain('invalidateUserSession:8')
    expect(events).not.toContain('invalidateUnread:8')
  })

  it('已处理过的申请: 闸门命中 0 行, 不提拔、不通知、不审计、不失效', async () => {
    gateMock.mockImplementation(record('creator_application.updateAndCount', 0))

    const response = await PUT(put({ applicationId: 1 }))

    await expect(response.json()).resolves.toBe('该申请已被处理, 请刷新后重试')
    expect(updateUserMock).not.toHaveBeenCalled()
    expect(createMessageMock).not.toHaveBeenCalled()
    expect(createAdminLogMock).not.toHaveBeenCalled()
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  // #6: 申请人在积压期间已被提拔, 角色更新命中 0 行不算失败, 申请照样标记通过
  it('申请人已经是创作者以上: 角色更新命中 0 行, 申请照样通过', async () => {
    updateUserMock.mockImplementation(record('user.updateAndCount', 0))

    const response = await PUT(put({ applicationId: 1 }))

    await expect(response.json()).resolves.toEqual({})
    expect(createMessageMock).toHaveBeenCalledTimes(1)
    expect(createAdminLogMock).toHaveBeenCalledTimes(1)
    expect(afterCommit()).toEqual([
      `invalidateUserSession:${APPLICANT}`,
      `invalidateUnread:${APPLICANT}`
    ])
  })

  it('申请不存在: 回 未找到该创作者请求, 不开事务', async () => {
    findApplicationMock.mockResolvedValue(null)

    const response = await PUT(put({ applicationId: 1 }))

    await expect(response.json()).resolves.toBe('未找到该创作者请求')
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('请求体只认 applicationId: 缺了它不查库', async () => {
    const response = await PUT(put({ messageId: 1, uid: 7 }))

    expect(typeof (await response.json())).toBe('string')
    expect(findApplicationMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })
})
