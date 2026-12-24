import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'

const {
  kunParsePutBodyMock,
  verifyHeaderCookieMock,
  findResourceMock,
  findAdminMock,
  transactionMock,
  planResourceRemovalMock,
  executeResourceRemovalMock,
  transitionResourcesMock,
  createLogMock,
  createMessageMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  kunParsePutBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  findResourceMock: vi.fn(),
  findAdminMock: vi.fn(),
  transactionMock: vi.fn(),
  planResourceRemovalMock: vi.fn(),
  executeResourceRemovalMock: vi.fn(),
  transitionResourcesMock: vi.fn(),
  createLogMock: vi.fn(),
  createMessageMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
}))

const events: string[] = []
const transactionClient = {
  admin_log: { create: createLogMock }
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
  kunParsePutBody: kunParsePutBodyMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_resource: { first: findResourceMock },
    user: { first: findAdminMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/message/message', () => ({
  createMessage: createMessageMock
}))

// 删除与状态迁移的锁、清理顺序、聚合重算、出箱与缓存失效由命令自己的测试覆盖;
// 这里只看入口怎么用它们
vi.mock('~/server/content/resource/remove', () => ({
  planResourceRemoval: planResourceRemovalMock,
  executeResourceRemoval: executeResourceRemovalMock
}))

vi.mock('~/server/content/resource/transition', () => ({
  transitionResources: transitionResourcesMock
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))

import { PUT as declinePut } from '~/app/api/admin/resource-apply/decline/route'
import { PUT as approvePut } from '~/app/api/admin/resource-apply/approve/route'

const request = new Request('http://localhost/api/admin/resource-apply', {
  method: 'PUT'
}) as unknown as Parameters<typeof declinePut>[0]

const pendingResource = {
  id: 3,
  name: 'r',
  section: 'patch',
  status: 2,
  user_id: 7,
  game_id: 10,
  user: { name: 'author' },
  game: { name: 'p', unique_id: 'unique-x' }
}

const txContext = expect.objectContaining({
  tx: kunTxDouble(transactionClient)
})

beforeEach(() => {
  vi.clearAllMocks()
  events.length = 0
  kunParsePutBodyMock.mockResolvedValue({ resourceId: 3, reason: '不合规' })
  // 操作者取自会话 (kunRoute 的 actor), 入口不再为拼文案重查 user
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99, role: 4, name: 'admin' })
  findResourceMock.mockResolvedValue(pendingResource)
  planResourceRemovalMock.mockResolvedValue({
    rows: [{ id: 3 }],
    skipped: [],
    refundPublishReward: true
  })
  executeResourceRemovalMock.mockResolvedValue({ deletedIds: [3] })
  transitionResourcesMock.mockResolvedValue([{ id: 3, from: 2 }])
  createLogMock.mockResolvedValue({})
  createMessageMock.mockResolvedValue({})
  invalidateUnreadMock.mockResolvedValue(undefined)
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) => {
      const result = await callback(transactionClient)
      events.push('transaction-commit')
      return result
    }
  )
})

describe('resource-apply decline', () => {
  it('deletes a pending resource through the removal command, guarded on the awaiting-approval status', async () => {
    const response = await declinePut(request)

    expect(await response.json()).toEqual({})
    // 回归护栏: 守卫必须是「仍待初审 (2)」, 且收回发布奖励
    expect(planResourceRemovalMock).toHaveBeenCalledWith(txContext, [3], {
      guard: { statusIn: [2] },
      refundPublishReward: true
    })
    expect(executeResourceRemovalMock).toHaveBeenCalledWith(
      txContext,
      await planResourceRemovalMock.mock.results[0].value
    )
    // 通知与审计随删除同事务
    expect(createMessageMock).toHaveBeenCalledTimes(1)
    expect(createMessageMock.mock.calls[0][0]).toEqual({
      type: 'system',
      content: '您上传的资源「r」未通过审核，原因：不合规',
      recipient_id: 7,
      link: '/unique-x?tab=resources&resourceSection=patch'
    })
    expect(createMessageMock.mock.calls[0][1]).toBe(
      kunTxDouble(transactionClient)
    )
    expect(createLogMock).toHaveBeenCalledTimes(1)
    expect(createLogMock).toHaveBeenCalledWith({
      data: {
        type: 'decline',
        user_id: 99,
        actor_name: 'admin',
        content:
          '管理员 admin 拒绝了一条资源\n\n拒绝原因:不合规\nGalgame 名称:p\n资源 ID:3\n资源标题:r\n上传用户:author'
      }
    })
    expect(findAdminMock).not.toHaveBeenCalled()
    expect(events).toEqual(['transaction-commit'])
    expect(invalidateUnreadMock).toHaveBeenCalledWith(7)
  })

  it('refuses to delete a resource that a concurrent approval already published', async () => {
    // 管理员先点「同意发布」(2→0) 后卡片仍在列表上, 再点「拒绝发布」: 行锁下读到 status 0
    planResourceRemovalMock.mockResolvedValue({
      rows: [],
      skipped: [{ id: 3, reason: 'status', status: 0 }],
      refundPublishReward: false
    })

    const response = await declinePut(request)

    expect(await response.json()).toBe('当前资源状态无需审核')
    // 事务回滚; 资源保留, 它评论区的站内信、任务、申诉、举报一概不清理
    expect(events).not.toContain('transaction-commit')
    expect(executeResourceRemovalMock).not.toHaveBeenCalled()
    expect(createMessageMock).not.toHaveBeenCalled()
    expect(createLogMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  it('bails out when the locked row no longer exists', async () => {
    // 并发的拒绝已删除该行
    planResourceRemovalMock.mockResolvedValue({
      rows: [],
      skipped: [{ id: 3, reason: 'gone' }],
      refundPublishReward: false
    })

    const response = await declinePut(request)

    expect(await response.json()).toBe('当前资源状态无需审核')
    expect(events).not.toContain('transaction-commit')
    expect(executeResourceRemovalMock).not.toHaveBeenCalled()
    expect(createMessageMock).not.toHaveBeenCalled()
  })

  it('propagates transaction failures', async () => {
    executeResourceRemovalMock.mockRejectedValue(new Error('connection lost'))

    await expect(declinePut(request)).rejects.toThrow('connection lost')
    expect(events).not.toContain('transaction-commit')
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })
})

describe('resource-apply approve', () => {
  it('publishes a pending resource through the transition command, guarded on the awaiting-approval status', async () => {
    const response = await approvePut(request)

    expect(await response.json()).toEqual({})
    // 只从待初审 (2) 转公开 (0); 待初审的资源没有在途审核任务
    expect(transitionResourcesMock).toHaveBeenCalledWith(txContext, [3], {
      from: [2],
      to: 0,
      openTasks: 'keep'
    })
    // 通知与审计随迁移同事务
    expect(createMessageMock).toHaveBeenCalledTimes(1)
    expect(createMessageMock.mock.calls[0][0]).toEqual({
      type: 'system',
      content: '您上传的资源「r」已通过审核，感谢分享！',
      recipient_id: 7,
      link: '/unique-x?tab=resources&resourceId=3'
    })
    expect(createMessageMock.mock.calls[0][1]).toBe(
      kunTxDouble(transactionClient)
    )
    expect(createLogMock).toHaveBeenCalledTimes(1)
    expect(createLogMock).toHaveBeenCalledWith({
      data: {
        type: 'approve',
        user_id: 99,
        actor_name: 'admin',
        content:
          '管理员 admin 审核通过了一条资源\n\nGalgame 名称:p\n资源 ID:3\n资源标题:r\n上传用户:author'
      }
    })
    expect(findAdminMock).not.toHaveBeenCalled()
    expect(events).toEqual(['transaction-commit'])
    expect(invalidateUnreadMock).toHaveBeenCalledWith(7)
  })

  it('returns the string contract when the row vanished mid-flight', async () => {
    // 事务外读到待初审, 行锁下已被并发的拒绝删除 (或已被另一次通过处理): 走字符串
    // 错误契约, 不是 500
    transitionResourcesMock.mockResolvedValue([])

    const response = await approvePut(request)

    expect(await response.json()).toBe('当前资源状态无需审核')
    expect(events).not.toContain('transaction-commit')
    expect(createMessageMock).not.toHaveBeenCalled()
    expect(createLogMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  it('keeps the pre-transaction status check', async () => {
    findResourceMock.mockResolvedValue({ ...pendingResource, status: 0 })

    const response = await approvePut(request)

    expect(await response.json()).toBe('当前资源状态无需审核')
    expect(transactionMock).not.toHaveBeenCalled()
  })
})
