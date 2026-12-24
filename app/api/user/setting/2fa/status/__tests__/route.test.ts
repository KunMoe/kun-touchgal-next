import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { findUniqueMock, verifyHeaderCookieMock, viewerSessionOfRequestMock } =
  vi.hoisted(() => ({
    findUniqueMock: vi.fn(),
    verifyHeaderCookieMock: vi.fn(),
    viewerSessionOfRequestMock: vi.fn()
  }))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user: { first: findUniqueMock }
  })
)
vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))
vi.mock('~/server/viewer/fromRequest', () => ({
  viewerSessionOfRequest: viewerSessionOfRequestMock
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { GET } from '~/app/api/user/setting/2fa/status/route'
import { kunLog } from '~/lib/log.server'

const request = () =>
  new NextRequest('http://localhost/api/user/setting/2fa/status')

beforeEach(() => {
  vi.resetAllMocks()
  viewerSessionOfRequestMock.mockResolvedValue({ kind: 'anonymous' })
})

describe('GET /api/user/setting/2fa/status', () => {
  it('returns the 2FA state of the signed-in account', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 7 })
    findUniqueMock.mockResolvedValue({
      enable_2fa: true,
      two_factor_secret: 'sealed',
      two_factor_backup: ['a', 'b', 'c']
    })

    const response = await GET(request())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      enabled: true,
      hasSecret: true,
      backupCodeLength: 3
    })
    expect(findUniqueMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 7 } })
    )
    expect(viewerSessionOfRequestMock).not.toHaveBeenCalled()
  })

  it('answers the fixed 未启用 to a guest without reading the database', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    const response = await GET(request())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      enabled: false,
      hasSecret: false,
      backupCodeLength: 0
    })
    expect(findUniqueMock).not.toHaveBeenCalled()
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 会话不可用不是游客: 拿游客那句「未启用」作答, 安全设置会把开着两步验证的账号显示成「未开启」
  it('answers 503 instead of 未启用 when the session is unavailable', async () => {
    const cause = new Error('redis down')
    verifyHeaderCookieMock.mockResolvedValue(null)
    viewerSessionOfRequestMock.mockResolvedValue({ kind: 'unavailable', cause })

    const response = await GET(request())

    expect(response.status).toBe(503)
    expect(await response.json()).toBe('会话服务暂时不可用')
    expect(findUniqueMock).not.toHaveBeenCalled()
    expect(kunLog).toHaveBeenCalledWith(
      'auth.session_unavailable',
      { source: 'route' },
      cause
    )
  })
})
