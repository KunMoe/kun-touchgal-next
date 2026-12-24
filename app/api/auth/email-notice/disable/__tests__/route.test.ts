import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { invalidateUserSessionMock, userUpdateManyMock } = vi.hoisted(() => ({
  invalidateUserSessionMock: vi.fn(),
  userUpdateManyMock: vi.fn()
}))

vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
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

import { POST } from '~/app/api/auth/email-notice/disable/route'
import { signUnsubscribeToken } from '~/server/mail/unsubscribeToken'

const post = async (body: unknown) => {
  const response = await POST(
    new Request('http://localhost/api/auth/email-notice/disable', {
      method: 'POST',
      body: JSON.stringify(body)
    }) as unknown as Parameters<typeof POST>[0]
  )
  return response.json()
}

const INVALID_LINK = '退订链接无效, 请您登录后在用户设置页面取消邮件订阅'
const LEGACY_CODE = '0b5d7b0c-3a51-4d4a-9a3a-0f6f2c5f7f10'

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('KUN_EMAIL_UNSUBSCRIBE_SECRET', 'k'.repeat(32))
  userUpdateManyMock.mockResolvedValue(1)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('POST /api/auth/email-notice/disable 凭签名令牌', () => {
  it('令牌对得上就关掉这个用户的邮件通知, 并让他的会话缓存失效', async () => {
    await expect(
      post({ uid: 42, token: signUnsubscribeToken(42) })
    ).resolves.toEqual({})

    expect(userUpdateManyMock).toHaveBeenCalledExactlyOnceWith({
      where: { id: 42 },
      data: { enable_email_notice: false }
    })
    expect(invalidateUserSessionMock).toHaveBeenCalledExactlyOnceWith(42)
  })

  it('落地页从查询串读到的 id 是字符串, 同样认', async () => {
    await expect(
      post({ uid: '42', token: signUnsubscribeToken(42) })
    ).resolves.toEqual({})

    expect(userUpdateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 42 } })
    )
  })

  it('同一个链接点几次都成功', async () => {
    const body = { uid: 42, token: signUnsubscribeToken(42) }

    await expect(post(body)).resolves.toEqual({})
    await expect(post(body)).resolves.toEqual({})

    expect(userUpdateManyMock).toHaveBeenCalledTimes(2)
  })

  it('账号已经不存在时仍按成功处理, 不为它写会话缓存', async () => {
    userUpdateManyMock.mockResolvedValue(0)

    await expect(
      post({ uid: 42, token: signUnsubscribeToken(42) })
    ).resolves.toEqual({})

    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
  })

  it.each([
    ['别的用户的令牌', () => ({ uid: 42, token: signUnsubscribeToken(43) })],
    ['瞎编的令牌', () => ({ uid: 42, token: 'A'.repeat(32) })]
  ])('%s被拒绝, 不写库', async (_, body) => {
    await expect(post(body())).resolves.toBe(INVALID_LINK)

    expect(userUpdateManyMock).not.toHaveBeenCalled()
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
  })

  it.each([
    ['令牌长度不对', { uid: 42, token: 'short' }],
    ['id 不是正整数', { uid: 0, token: 'A'.repeat(32) }],
    ['id 带小数', { uid: 4.2, token: 'A'.repeat(32) }],
    ['id 超出 int4', { uid: 2147483648, token: 'A'.repeat(32) }],
    ['什么都没带', {}],
    ['请求体不是对象', null],
    [
      '改用签名之前的旧链接 (邮箱与验证码)',
      { email: 'kun@example.com', validateEmailCode: LEGACY_CODE }
    ]
  ])('%s的请求在解析时就被拒绝', async (_, body) => {
    await expect(post(body)).resolves.toBe(INVALID_LINK)

    expect(userUpdateManyMock).not.toHaveBeenCalled()
  })
})
