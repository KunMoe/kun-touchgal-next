import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  verifyHeaderCookieMock,
  queryRawMock,
  getUnreadMessageStatusMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  queryRawMock: vi.fn(),
  getUnreadMessageStatusMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
}))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    query: queryRawMock
  })
)

vi.mock('../../unread/service', () => ({
  getUnreadMessageStatus: getUnreadMessageStatusMock
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))

import { deadlockDetected } from '~/prisma/__tests__/support/dbErrors'
import { PUT } from '~/app/api/message/read/route'

const UID = 7

describe('message/read PUT', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    verifyHeaderCookieMock.mockResolvedValue({ uid: UID })
    queryRawMock.mockResolvedValue([{ count: 0 }])
    invalidateUnreadMock.mockResolvedValue(undefined)
    getUnreadMessageStatusMock.mockResolvedValue({
      hasUnreadNotification: false,
      hasUnreadConversation: false
    })
  })

  it('invalidates the unread cache before recomputing status', async () => {
    const res = await PUT({} as never)

    expect(invalidateUnreadMock).toHaveBeenCalledWith(UID)
    expect(getUnreadMessageStatusMock).toHaveBeenCalledWith(UID)
    expect(invalidateUnreadMock.mock.invocationCallOrder[0]).toBeLessThan(
      getUnreadMessageStatusMock.mock.invocationCallOrder[0]
    )
    expect(await res.json()).toEqual({
      hasUnreadNotification: false,
      hasUnreadConversation: false
    })
  })

  it('does not touch the cache when unauthenticated', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)

    await PUT({} as never)

    expect(invalidateUnreadMock).not.toHaveBeenCalled()
    expect(getUnreadMessageStatusMock).not.toHaveBeenCalled()
  })

  it('writes the read timestamp as a utc wall clock', async () => {
    await PUT({} as never)

    const [{ sql }] = queryRawMock.mock.calls[0]
    expect(sql).toContain("updated = now() AT TIME ZONE 'UTC'")
    expect(sql).not.toMatch(/now\(\)(?!\s+AT TIME ZONE)/i)
  })

  it('retries the batch when the statement is rolled back by a deadlock', async () => {
    queryRawMock
      .mockRejectedValueOnce(deadlockDetected())
      .mockResolvedValueOnce([{ count: 3 }])
      .mockResolvedValueOnce([{ count: 0 }])

    const res = await PUT({} as never)

    expect(queryRawMock).toHaveBeenCalledTimes(3)
    expect(res.status).toBe(200)
  })

  it('does not retry other errors', async () => {
    const boom = new Error('connection lost')
    queryRawMock.mockRejectedValueOnce(boom)

    await expect(PUT({} as never)).rejects.toBe(boom)
    expect(queryRawMock).toHaveBeenCalledTimes(1)
  })
})
