import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { invalidateUserSessionMock, userUpdateManyMock } = vi.hoisted(() => ({
  invalidateUserSessionMock: vi.fn(),
  userUpdateManyMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user: {
      updateAndCount: userUpdateManyMock
    }
  })
)

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: invalidateUserSessionMock
}))

import { GET, POST } from '~/app/api/auth/email-notice/one-click/route'
import { proxy } from '~/proxy'
import {
  createUnsubscribeHeaders,
  createUnsubscribeUrl,
  signUnsubscribeToken
} from '~/server/mail/unsubscribeToken'

const SITE = 'https://www.example.com'

// 邮件头里的那个地址, 去掉尖括号
const headerUrl = (uid: number) =>
  createUnsubscribeHeaders(uid)['List-Unsubscribe'].slice(1, -1)

// 邮箱服务商的请求 (RFC 8058 3.2): 没有 cookie、Origin 与自定义头, 请求体只有固定的一对键值
const providerRequest = (url: string, body: BodyInit) =>
  new NextRequest(url, { method: 'POST', body })

const formBody = () => {
  const form = new FormData()
  form.set('List-Unsubscribe', 'One-Click')
  return form
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('KUN_EMAIL_UNSUBSCRIBE_SECRET', 'k'.repeat(32))
  vi.stubEnv('NEXT_PUBLIC_KUN_SITE_ADDRESS_PROD', SITE)
  userUpdateManyMock.mockResolvedValue(1)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('POST /api/auth/email-notice/one-click', () => {
  it.each([
    ['multipart/form-data', formBody],
    [
      'application/x-www-form-urlencoded',
      () => new URLSearchParams({ 'List-Unsubscribe': 'One-Click' })
    ]
  ])(
    '照邮件头里的地址发来的 %s 请求过得了 proxy, 并关掉这个用户的邮件通知',
    async (_, body) => {
      const passed = await proxy(providerRequest(headerUrl(42), body()))
      expect(passed.headers.get('x-middleware-next')).toBe('1')

      const response = await POST(providerRequest(headerUrl(42), body()))

      expect(response.status).toBe(200)
      expect(userUpdateManyMock).toHaveBeenCalledExactlyOnceWith({
        where: { id: 42 },
        data: { enable_email_notice: false }
      })
      expect(invalidateUserSessionMock).toHaveBeenCalledExactlyOnceWith(42)
    }
  )

  it('重复发来与账号已不存在都回 200', async () => {
    userUpdateManyMock.mockResolvedValue(0)

    const response = await POST(providerRequest(headerUrl(42), formBody()))

    expect(response.status).toBe(200)
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
  })

  it.each([
    ['别的用户的令牌', () => `?u=42&t=${signUnsubscribeToken(43)}`],
    ['被截断的令牌', () => `?u=42&t=${signUnsubscribeToken(42).slice(0, 20)}`],
    ['id 不是正整数', () => `?u=0&t=${signUnsubscribeToken(42)}`],
    ['没有令牌', () => '?u=42'],
    ['什么都没带', () => '']
  ])('%s回 400, 不写库', async (_, search) => {
    const response = await POST(
      providerRequest(
        `${SITE}/api/auth/email-notice/one-click${search()}`,
        formBody()
      )
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toBe(
      '退订链接无效, 请您登录后在用户设置页面取消邮件订阅'
    )
    expect(userUpdateManyMock).not.toHaveBeenCalled()
  })
})

describe('GET /api/auth/email-notice/one-click', () => {
  it('带着同样的参数转到退订页, 不退订', async () => {
    // 自托管下 req.url 的主机是进程的监听地址, 不能拿它当跳转的基址
    const { search } = new URL(headerUrl(42))
    const response = await GET(
      new NextRequest(
        `http://localhost:3000/api/auth/email-notice/one-click${search}`
      )
    )

    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(createUnsubscribeUrl(42))
    expect(userUpdateManyMock).not.toHaveBeenCalled()
  })
})
