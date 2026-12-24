import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { verifyHeaderCookieMock, transactionMock, tx } = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  transactionMock: vi.fn(),
  tx: {
    user: { first: vi.fn(), forUpdate: vi.fn() },
    game_resource: { count: vi.fn() },
    creator_application: { first: vi.fn(), create: vi.fn() }
  }
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

// 提交只在事务里读写 (申请人的 user 行锁之下), 顶层客户端只用来开事务
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    transaction: transactionMock
  })
)

import { POST } from '~/app/api/apply/route'

const UID = 7
const TOO_FEW_RESOURCES = '您暂时不可以申请成为创作者, 您可以继续发布资源'
const ALREADY_CREATOR = '您已经是一名创作者了! 无需重复申请'
const PENDING = '您有一条正在进行中的申请, 请等待该申请的完成'

const asPayload = (role: number) => ({ uid: UID, name: 'kun', role })

// 库里的状态: user.role、名下资源数、待处理的申请
const seed = (role: number, resources: number, pending = false) => {
  tx.user.first.mockResolvedValue({ role })
  tx.game_resource.count.mockResolvedValue(resources)
  tx.creator_application.first.mockResolvedValue(pending ? { id: 9 } : null)
}

const postRequest = () =>
  new NextRequest('http://localhost/api/apply', { method: 'POST' })

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue(asPayload(1))
  tx.user.forUpdate.mockResolvedValue({ id: UID })
  seed(1, 3)
  tx.creator_application.create.mockResolvedValue({ id: 1 })
  transactionMock.mockImplementation(
    async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)
  )
})

describe('POST /api/apply 申请创作者的闸门', () => {
  it('未登录返回 用户未登录, 不查库', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await POST(postRequest())

    expect(await res.json()).toBe('用户未登录')
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('用户行不存在返回 未找到该用户', async () => {
    tx.user.forUpdate.mockResolvedValue(null)
    const res = await POST(postRequest())

    expect(await res.json()).toBe('未找到该用户')
    expect(tx.user.forUpdate.mock.calls[0][0].where).toEqual({ id: UID })
    expect(tx.creator_application.create).not.toHaveBeenCalled()
  })

  it('资源数为 3 时 role 1 提交申请', async () => {
    const res = await POST(postRequest())

    expect(await res.json()).toEqual({})
    expect(tx.creator_application.create).toHaveBeenCalledWith({
      data: { user_id: UID }
    })
  })

  it.each([2, 3, 4])(
    '资源数为 3 时 role %i 返回 已经是创作者, 不发申请',
    async (role) => {
      verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
      seed(role, 3)
      const res = await POST(postRequest())

      expect(await res.json()).toBe(ALREADY_CREATOR)
      expect(tx.creator_application.first).not.toHaveBeenCalled()
      expect(tx.creator_application.create).not.toHaveBeenCalled()
    }
  )

  // T43 有意改了先后: 旧版先数资源, role ≥ 2 而资源不足的人得到的是「资源不足」。现在三处
  // (/apply 页、状态接口、提交) 共用一份判定, 创作者在数资源之前就判定
  it.each([2, 3, 4])(
    '资源数为 2 时 role %i 也返回 已经是创作者 (创作者检查先于资源数检查, T43 起)',
    async (role) => {
      verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
      seed(role, 2)
      const res = await POST(postRequest())

      expect(await res.json()).toBe(ALREADY_CREATOR)
      expect(tx.game_resource.count).not.toHaveBeenCalled()
      expect(tx.creator_application.create).not.toHaveBeenCalled()
    }
  )

  it('资源数为 2 时 role 1 返回 资源不足', async () => {
    seed(1, 2)
    const res = await POST(postRequest())

    expect(await res.json()).toBe(TOO_FEW_RESOURCES)
    expect(tx.creator_application.create).not.toHaveBeenCalled()
  })

  it('创作者检查按库内 role: 会话 role 1、库内 role 2 被拒', async () => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(1))
    seed(2, 3)
    const res = await POST(postRequest())

    expect(await res.json()).toBe(ALREADY_CREATOR)
    expect(tx.creator_application.create).not.toHaveBeenCalled()
  })

  it('创作者检查按库内 role: 会话 role 2、库内 role 1 放行', async () => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(2))
    seed(1, 3)
    const res = await POST(postRequest())

    expect(await res.json()).toEqual({})
    expect(tx.creator_application.create).toHaveBeenCalledTimes(1)
  })

  // 待处理的申请先于资源数判定: 资源不足的人也看到「审核中」
  it.each([3, 2])(
    '已有待处理的申请时返回等待提示, 不重复申请 (资源数 %i)',
    async (resources) => {
      seed(1, resources, true)
      const res = await POST(postRequest())

      expect(await res.json()).toBe(PENDING)
      expect(tx.creator_application.first).toHaveBeenCalledWith({
        where: { user_id: UID, status: 'pending' },
        select: { id: true }
      })
      expect(tx.creator_application.create).not.toHaveBeenCalled()
    }
  )
})
