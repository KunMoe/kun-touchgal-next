import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  updateManyMock,
  deleteKunTokenMock,
  deleteOthersMock,
  reissueMock,
  invalidateMock,
  cookieDeleteMock,
  noticeMock
} = vi.hoisted(() => ({
  updateManyMock: vi.fn(),
  deleteKunTokenMock: vi.fn(),
  deleteOthersMock: vi.fn(),
  reissueMock: vi.fn(),
  invalidateMock: vi.fn(),
  cookieDeleteMock: vi.fn(),
  noticeMock: vi.fn()
}))

vi.mock('~/server/auth/session', () => ({
  deleteKunToken: deleteKunTokenMock,
  deleteOtherKunTokenSessions: deleteOthersMock,
  reissueKunSessionToken: reissueMock
}))
vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: invalidateMock
}))
vi.mock('~/server/mail/securityNotice', () => ({
  scheduleSecurityNotice: noticeMock
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({ delete: cookieDeleteMock })
}))

import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import {
  applyKunCredentialChange,
  finishKunSecurityEvent,
  KUN_SECURITY_POLICY
} from '~/server/auth/securityEvents'
import type { KunGalgamePayload } from '~/server/auth/session'

const NOW = new Date('2027-01-15T08:00:00.000Z')
const db = kunTxDouble({ user: { updateAndCount: updateManyMock } })
const current: KunGalgamePayload = {
  iss: 'i',
  aud: 'a',
  jti: 'current-jti',
  uid: 7,
  name: 'kun',
  role: 1,
  auth_time: 100,
  exp: 9999999999
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  updateManyMock.mockResolvedValue(1)
  deleteOthersMock.mockResolvedValue(2)
  reissueMock.mockResolvedValue(true)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('KUN_SECURITY_POLICY', () => {
  // 改这张表就是改「哪个账号事件吊销什么、要不要告诉本人」: 让这里变红, 逼着改的人看见
  it('每个事件的策略', () => {
    expect(KUN_SECURITY_POLICY).toEqual({
      'password-changed': {
        bumpStamp: true,
        current: 'revoke',
        redis: 'all',
        notify: true
      },
      'password-reset': {
        bumpStamp: true,
        current: 'none',
        redis: 'all',
        notify: true
      },
      'password-rehashed': {
        bumpStamp: false,
        current: 'none',
        redis: 'none',
        notify: false
      },
      'email-changed': {
        bumpStamp: true,
        current: 'keep',
        redis: 'others',
        notify: false
      },
      'email-reverted': {
        bumpStamp: true,
        current: 'none',
        redis: 'all',
        notify: false
      },
      '2fa-secret-staged': {
        bumpStamp: false,
        current: 'none',
        redis: 'none',
        notify: false
      },
      '2fa-secret-sealed': {
        bumpStamp: false,
        current: 'none',
        redis: 'none',
        notify: false
      },
      '2fa-enabled': {
        bumpStamp: true,
        current: 'keep',
        redis: 'others',
        notify: true
      },
      '2fa-disabled': {
        bumpStamp: true,
        current: 'keep',
        redis: 'others',
        notify: true
      },
      '2fa-disabled-by-admin': {
        bumpStamp: false,
        current: 'none',
        redis: 'all',
        notify: true
      },
      'admin-edited': {
        bumpStamp: false,
        current: 'none',
        redis: 'all',
        notify: false
      },
      'admin-credentials-changed': {
        bumpStamp: true,
        current: 'none',
        redis: 'all',
        notify: true
      },
      'creator-approved': {
        bumpStamp: false,
        current: 'none',
        redis: 'none',
        notify: false
      },
      'username-reserved-migrated': {
        bumpStamp: false,
        current: 'none',
        redis: 'all',
        notify: false
      },
      'other-sessions-revoked': {
        bumpStamp: true,
        current: 'keep',
        redis: 'others',
        notify: false
      },
      'account-deletion-started': {
        bumpStamp: false,
        current: 'none',
        redis: 'all',
        notify: false
      },
      'account-deleted': {
        bumpStamp: false,
        current: 'none',
        redis: 'all',
        notify: false
      },
      'ban-detected': {
        bumpStamp: false,
        current: 'none',
        redis: 'all',
        notify: false
      }
    })
  })
})

describe('applyKunCredentialChange', () => {
  it('刷新戳的事件: 戳与凭据写在同一个 data 里, 前置条件留在平铺 WHERE 里', async () => {
    const result = await applyKunCredentialChange(db, {
      uid: 7,
      event: 'password-changed',
      where: (user) => user.password.eq('old-hash'),
      data: { password: 'new-hash' }
    })

    expect(updateManyMock).toHaveBeenCalledTimes(1)
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: 7, password: 'old-hash' },
      data: { password: 'new-hash', security_stamp: NOW }
    })
    expect(result).toEqual({ count: 1, stamp: NOW })
  })

  it('不刷新戳的事件: data 原样写入', async () => {
    const result = await applyKunCredentialChange(db, {
      uid: 7,
      event: 'password-rehashed',
      data: { password: 'new-hash' }
    })

    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { password: 'new-hash' }
    })
    expect(result).toEqual({ count: 1, stamp: null })
  })

  it('调用方的 where 不能把 id 换掉', async () => {
    await applyKunCredentialChange(db, {
      uid: 7,
      event: 'admin-edited',
      where: (user) => user.id.eq(8),
      data: { status: 2 }
    })

    // 两个条件都在, 哪一行都不匹配
    expect(updateManyMock.mock.calls[0][0].where).toEqual({
      id: 7,
      AND: [{ id: 8 }]
    })
  })

  it.each([
    ['令牌不带戳 (0) 时要求库里也是 null', 0, null],
    [
      '令牌带戳时要求库里是同一个值',
      NOW.getTime() - 5000,
      new Date(NOW.getTime() - 5000)
    ]
  ])(
    '保留并重签当前会话的事件以当前令牌的戳为条件: %s',
    async (_label, currentStamp, expected) => {
      await applyKunCredentialChange(db, {
        uid: 7,
        event: 'other-sessions-revoked',
        data: {},
        currentStamp
      })

      expect(updateManyMock).toHaveBeenCalledWith({
        where: { security_stamp: expected, id: 7 },
        data: { security_stamp: NOW }
      })
    }
  )

  it('保留并重签当前会话的事件不传当前令牌的戳就抛错', async () => {
    await expect(
      applyKunCredentialChange(db, {
        uid: 7,
        event: 'email-changed',
        data: { email: 'b' }
      })
    ).rejects.toThrow()
    expect(updateManyMock).not.toHaveBeenCalled()
  })

  it('命中 0 行 (前置条件落空): 没有写下戳', async () => {
    updateManyMock.mockResolvedValue(0)

    expect(
      await applyKunCredentialChange(db, {
        uid: 7,
        event: 'password-reset',
        data: { password: 'h' }
      })
    ).toEqual({ count: 0, stamp: null })
  })
})

describe('finishKunSecurityEvent', () => {
  it('删光会话: 失效缓存、删全部会话键, 不碰当前会话', async () => {
    await finishKunSecurityEvent(7, 'password-reset')

    expect(invalidateMock).toHaveBeenCalledWith(7)
    expect(deleteKunTokenMock).toHaveBeenCalledWith(7)
    expect(deleteOthersMock).not.toHaveBeenCalled()
    expect(cookieDeleteMock).not.toHaveBeenCalled()
    expect(reissueMock).not.toHaveBeenCalled()
  })

  it('current: revoke 清掉当前会话的 cookie', async () => {
    await finishKunSecurityEvent(7, 'password-changed', { current, stamp: NOW })

    expect(deleteKunTokenMock).toHaveBeenCalledWith(7)
    expect(cookieDeleteMock).toHaveBeenCalledWith('kun-touchgal-token')
    expect(reissueMock).not.toHaveBeenCalled()
  })

  it('redis: others + current: keep: 删掉其它会话, 当前会话带着新戳重签, 返回删掉了几个', async () => {
    const result = await finishKunSecurityEvent(7, 'other-sessions-revoked', {
      current,
      stamp: NOW
    })

    expect(deleteOthersMock).toHaveBeenCalledWith(7, 'current-jti')
    expect(deleteKunTokenMock).not.toHaveBeenCalled()
    expect(cookieDeleteMock).not.toHaveBeenCalled()
    expect(reissueMock).toHaveBeenCalledWith(current, NOW)
    expect(result).toEqual({ revokedOthers: 2, currentLost: false })
    // 先重签再失效鉴权缓存: 反过来的话, 夹在中间的并发请求会把当前会话删掉
    // (交错的行为在 securityEvents.race.test.ts)
    expect(reissueMock.mock.invocationCallOrder[0]).toBeLessThan(
      invalidateMock.mock.invocationCallOrder[0]
    )
  })

  it('重签时当前会话已经不在了: 照常吊销其它会话, 并告诉调用方', async () => {
    reissueMock.mockResolvedValue(false)

    expect(
      await finishKunSecurityEvent(7, 'other-sessions-revoked', {
        current,
        stamp: NOW
      })
    ).toEqual({ revokedOthers: 2, currentLost: true })
    expect(invalidateMock).toHaveBeenCalledWith(7)
  })

  it('重签抛错: 仍然失效缓存、删掉其它会话, 再把错误抛出去', async () => {
    reissueMock.mockRejectedValue(new Error('redis down'))

    await expect(
      finishKunSecurityEvent(7, 'other-sessions-revoked', {
        current,
        stamp: NOW
      })
    ).rejects.toThrow('redis down')
    expect(invalidateMock).toHaveBeenCalledWith(7)
    expect(deleteOthersMock).toHaveBeenCalledWith(7, 'current-jti')
  })

  it.each(['email-changed', '2fa-enabled', '2fa-disabled'] as const)(
    '%s: 其它设备登出, 当前会话重签',
    async (event) => {
      await finishKunSecurityEvent(7, event, { current, stamp: NOW })

      expect(deleteOthersMock).toHaveBeenCalledWith(7, 'current-jti')
      expect(reissueMock).toHaveBeenCalledWith(current, NOW)
      expect(deleteKunTokenMock).not.toHaveBeenCalled()
    }
  )

  it('刷新了戳却没传新戳: 抛错, 不留一个带旧戳的当前会话', async () => {
    await expect(
      finishKunSecurityEvent(7, 'email-changed', { current, stamp: null })
    ).rejects.toThrow()
    expect(reissueMock).not.toHaveBeenCalled()
  })

  it('撤销邮箱变更: 删光会话, 没有当前会话要处理', async () => {
    await finishKunSecurityEvent(7, 'email-reverted')

    expect(deleteKunTokenMock).toHaveBeenCalledWith(7)
    expect(reissueMock).not.toHaveBeenCalled()
  })

  it('只失效缓存的事件不删任何会话键', async () => {
    await finishKunSecurityEvent(7, 'creator-approved')

    expect(invalidateMock).toHaveBeenCalledWith(7)
    expect(deleteKunTokenMock).not.toHaveBeenCalled()
    expect(deleteOthersMock).not.toHaveBeenCalled()
  })

  it('需要当前会话的事件不传就抛错 (写错了, 不是悄悄删光)', async () => {
    await expect(
      finishKunSecurityEvent(7, 'other-sessions-revoked')
    ).rejects.toThrow()
    await expect(
      finishKunSecurityEvent(7, 'password-changed')
    ).rejects.toThrow()
    expect(deleteKunTokenMock).not.toHaveBeenCalled()
    expect(deleteOthersMock).not.toHaveBeenCalled()
  })

  it('删键失败照常往外抛: 不刷新安全戳的事件只靠删键吊销', async () => {
    deleteKunTokenMock.mockRejectedValue(new Error('redis down'))

    await expect(finishKunSecurityEvent(7, 'password-reset')).rejects.toThrow(
      'redis down'
    )
    // 变更已经提交了: 吊销没做完, 也要告诉本人
    expect(noticeMock).toHaveBeenCalledTimes(1)
  })

  it('要通知的事件: 按策略安排一封, 带上调用方给的收件地址', async () => {
    await finishKunSecurityEvent(7, 'admin-credentials-changed', {
      noticeEmail: 'before@example.com'
    })
    await finishKunSecurityEvent(7, 'password-reset')

    expect(noticeMock.mock.calls).toEqual([
      [7, 'admin-credentials-changed', 'before@example.com'],
      [7, 'password-reset', undefined]
    ])
  })

  it('不通知的事件不发信, 传了收件地址也不发', async () => {
    await finishKunSecurityEvent(7, 'admin-edited', {
      noticeEmail: 'before@example.com'
    })
    await finishKunSecurityEvent(7, 'email-changed', { current, stamp: NOW })

    expect(noticeMock).not.toHaveBeenCalled()
  })
})
