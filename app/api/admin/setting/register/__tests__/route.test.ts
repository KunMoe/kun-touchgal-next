import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { verifyHeaderCookieMock, setKvMock, delKvMock, createLogMock } =
  vi.hoisted(() => ({
    verifyHeaderCookieMock: vi.fn(),
    setKvMock: vi.fn(),
    delKvMock: vi.fn(),
    createLogMock: vi.fn()
  }))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))
vi.mock('~/lib/redis', () => ({
  getKv: vi.fn(),
  setKv: setKvMock,
  delKv: delKvMock
}))
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    admin_log: { create: createLogMock }
  })
)

import { PUT } from '~/app/api/admin/setting/register/route'

const KEY = 'admin:setting:register'

const put = (disableRegister: boolean) =>
  new NextRequest('http://localhost/api/admin/setting/register', {
    method: 'PUT',
    body: JSON.stringify({ disableRegister })
  })

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 4, name: 'root' })
})

// 开关只存在 Redis 里, 没有可以同事务的库写入: 先生效, 再用顶层客户端记审计
describe('PUT /api/admin/setting/register', () => {
  it('关闭注册: 写开关, 之后记一条审计', async () => {
    const response = await PUT(put(true))

    expect(await response.json()).toEqual({})
    expect(setKvMock.mock.calls).toEqual([[KEY, 'true']])
    expect(delKvMock).not.toHaveBeenCalled()
    expect(createLogMock.mock.calls).toEqual([
      [
        {
          data: {
            type: 'update',
            user_id: 1,
            actor_name: 'root',
            content: '管理员 root 关闭了用户注册'
          }
        }
      ]
    ])
    expect(setKvMock.mock.invocationCallOrder[0]).toBeLessThan(
      createLogMock.mock.invocationCallOrder[0]
    )
  })

  it('开启注册: 删开关, 之后记一条审计', async () => {
    const response = await PUT(put(false))

    expect(await response.json()).toEqual({})
    expect(delKvMock.mock.calls).toEqual([[KEY]])
    expect(setKvMock).not.toHaveBeenCalled()
    expect(createLogMock.mock.calls[0][0].data.content).toBe(
      '管理员 root 开启了用户注册'
    )
  })

  it('开关没写进去: 不记审计', async () => {
    setKvMock.mockRejectedValue(new Error('redis down'))

    await expect(PUT(put(true))).rejects.toThrow('redis down')
    expect(createLogMock).not.toHaveBeenCalled()
  })

  it('非超级管理员: 不碰开关, 不记审计', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 2, role: 3, name: 'mod' })

    const response = await PUT(put(true))

    expect(await response.json()).toBe('本页面仅超级管理员可访问')
    expect(setKvMock).not.toHaveBeenCalled()
    expect(createLogMock).not.toHaveBeenCalled()
  })
})
