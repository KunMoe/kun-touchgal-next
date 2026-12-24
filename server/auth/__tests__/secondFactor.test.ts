import { createHmac } from 'crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  findUniqueMock,
  reserveAttemptMock,
  setKvIfAbsentMock,
  settleSuccessMock
} = vi.hoisted(() => ({
  findUniqueMock: vi.fn(),
  reserveAttemptMock: vi.fn(),
  setKvIfAbsentMock: vi.fn(),
  settleSuccessMock: vi.fn()
}))

vi.mock('~/lib/redis', () => ({ setKvIfAbsent: setKvIfAbsentMock }))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user: { first: findUniqueMock }
  })
)

vi.mock('~/server/auth/attemptBudget', () => ({
  reserveAttempt: reserveAttemptMock,
  settleSuccess: settleSuccessMock
}))

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'
import {
  checkTotp,
  createTotpKey,
  issueBackupCodes,
  matchTotpStep,
  verifyEnrollmentCode,
  verifySecondFactor
} from '~/server/auth/secondFactor'
import { hashTwoFactorBackupCode } from '~/server/auth/twoFactorBackupCode'
import { createSecretBox } from '~/lib/crypto/secretBox'

const totpBox = createSecretBox('KUN_TWO_FACTOR_SECRET_ENC_KEY')

// 不借 time2fa 自己来当答案: 按 RFC 4226 / 6238 用 node:crypto 独立算一遍
// (HMAC-SHA1、动态截断、6 位、30 秒步长), 身份验证器应用算出来的就是这个值
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const decodeBase32 = (value: string) => {
  const bits = [...value]
    .map((char) => BASE32.indexOf(char).toString(2).padStart(5, '0'))
    .join('')
  const bytes = bits.match(/.{8}/g) ?? []
  return Buffer.from(bytes.map((byte) => parseInt(byte, 2)))
}
const referenceCode = (secret: string, step: number) => {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', decodeBase32(secret))
    .update(counter)
    .digest()
  const offset = digest[digest.length - 1] & 0xf
  const value = digest.readUInt32BE(offset) & 0x7fffffff
  return String(value % 1_000_000).padStart(6, '0')
}

// 10 字节密钥的 base32 (16 个字符), 与 time2fa 生成的形状一致
const SECRET = 'JBSWY3DPEHPK3PXP'
const STEP = 59_000_000
const NOW = STEP * 30_000 + 12_000

const enabledUser = {
  enable_2fa: true,
  two_factor_secret: SECRET,
  two_factor_backup: [] as string[]
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.stubEnv(
    'KUN_TWO_FACTOR_BACKUP_PEPPER',
    'test-only-two-factor-backup-pepper-1234567890'
  )
  vi.stubEnv(
    'KUN_TWO_FACTOR_SECRET_ENC_KEY',
    'test-only-two-factor-secret-kek-1234567890'
  )
  reserveAttemptMock.mockResolvedValue({ allowed: true, remaining: [9, 4] })
  settleSuccessMock.mockResolvedValue(true)
  setKvIfAbsentMock.mockResolvedValue(true)
  findUniqueMock.mockResolvedValue(enabledUser)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('matchTotpStep', () => {
  it('returns the matched time step for the current, previous and next code', () => {
    expect(matchTotpStep(SECRET, referenceCode(SECRET, STEP), NOW)).toBe(STEP)
    expect(matchTotpStep(SECRET, referenceCode(SECRET, STEP - 1), NOW)).toBe(
      STEP - 1
    )
    expect(matchTotpStep(SECRET, referenceCode(SECRET, STEP + 1), NOW)).toBe(
      STEP + 1
    )
  })

  it('rejects codes two steps away in either direction', () => {
    expect(
      matchTotpStep(SECRET, referenceCode(SECRET, STEP - 2), NOW)
    ).toBeNull()
    expect(
      matchTotpStep(SECRET, referenceCode(SECRET, STEP + 2), NOW)
    ).toBeNull()
  })

  it('moves the window exactly at the 30-second boundary', () => {
    const code = referenceCode(SECRET, STEP - 1)

    // 当前步的最后一毫秒: 前一步的码还在窗口内
    expect(matchTotpStep(SECRET, code, (STEP + 1) * 30_000 - 1)).toBe(STEP - 1)
    // 进入下一步: 它成了两步之前的码
    expect(matchTotpStep(SECRET, code, (STEP + 1) * 30_000)).toBeNull()
  })

  it('depends only on the time passed in, not on the clock', () => {
    vi.setSystemTime(0)

    expect(matchTotpStep(SECRET, referenceCode(SECRET, STEP), NOW)).toBe(STEP)
  })

  it('ignores whitespace and rejects anything that is not six characters', () => {
    const code = referenceCode(SECRET, STEP)

    expect(
      matchTotpStep(SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, NOW)
    ).toBe(STEP)
    expect(matchTotpStep(SECRET, code.slice(0, 5), NOW)).toBeNull()
    expect(matchTotpStep(SECRET, `${code}0`, NOW)).toBeNull()
    expect(matchTotpStep(SECRET, '', NOW)).toBeNull()
  })

  it('does not accept a code derived from another secret', () => {
    expect(
      matchTotpStep(SECRET, referenceCode('KRSXG5CTMVRXEZLU', STEP), NOW)
    ).toBeNull()
  })
})

describe('checkTotp', () => {
  it('records the matched time step per user for two minutes', async () => {
    await expect(
      checkTotp(7, SECRET, referenceCode(SECRET, STEP - 1))
    ).resolves.toBe('ok')

    expect(setKvIfAbsentMock).toHaveBeenCalledExactlyOnceWith(
      `auth:totp:used:7:${STEP - 1}`,
      '1',
      120
    )
  })

  it('reports a replay when the time step was already recorded', async () => {
    setKvIfAbsentMock.mockResolvedValue(false)

    await expect(
      checkTotp(7, SECRET, referenceCode(SECRET, STEP))
    ).resolves.toBe('replayed')
  })

  it('does not record anything for a wrong code', async () => {
    await expect(checkTotp(7, SECRET, '000000')).resolves.toBe('invalid')

    expect(setKvIfAbsentMock).not.toHaveBeenCalled()
  })

  it('throws when the time step cannot be recorded', async () => {
    setKvIfAbsentMock.mockRejectedValue(new Error('redis unavailable'))

    await expect(
      checkTotp(7, SECRET, referenceCode(SECRET, STEP))
    ).rejects.toThrow('redis unavailable')
  })

  // 库里存的是密文; 回填之前的存量明文 (上面几例) 照样能校验
  it('checks a code against a sealed secret', async () => {
    const stored = totpBox.seal(SECRET)

    await expect(
      checkTotp(7, stored, referenceCode(SECRET, STEP))
    ).resolves.toBe('ok')
    await expect(checkTotp(7, stored, '000000')).resolves.toBe('invalid')
  })

  it('throws instead of answering when the sealed secret cannot be opened', async () => {
    const stored = totpBox.seal(SECRET)
    vi.stubEnv(
      'KUN_TWO_FACTOR_SECRET_ENC_KEY',
      'another-kek-that-is-long-enough-123'
    )

    await expect(
      checkTotp(7, stored, referenceCode(SECRET, STEP))
    ).rejects.toThrow()
    expect(setKvIfAbsentMock).not.toHaveBeenCalled()
  })
})

describe('verifySecondFactor', () => {
  const totp = () =>
    ({ kind: 'totp', code: referenceCode(SECRET, STEP) }) as const
  const ctx = { ip: '203.0.113.8' }

  it('reserves the step-up budget, checks the code, then settles the same budget', async () => {
    await expect(verifySecondFactor(7, totp(), ctx)).resolves.toEqual({
      ok: true
    })

    const [dims] = reserveAttemptMock.mock.calls[0]
    expect(dims.map((dim: { key: string }) => dim.key)).toEqual([
      'auth:stepup:2fa:uid:7',
      expect.stringMatching(/^auth:stepup:2fa:uid-ip:7:[0-9a-f]{64}$/)
    ])
    expect(settleSuccessMock).toHaveBeenCalledExactlyOnceWith(dims)
    expect(reserveAttemptMock.mock.invocationCallOrder[0]).toBeLessThan(
      findUniqueMock.mock.invocationCallOrder[0]
    )
    expect(setKvIfAbsentMock.mock.invocationCallOrder[0]).toBeLessThan(
      settleSuccessMock.mock.invocationCallOrder[0]
    )
  })

  it('refuses without reading any credential when the budget is used up', async () => {
    reserveAttemptMock.mockResolvedValue({
      allowed: false,
      reason: 'exhausted',
      dimension: 'auth:stepup:2fa:uid:7'
    })

    await expect(verifySecondFactor(7, totp(), ctx)).resolves.toEqual({
      ok: false,
      reason: 'locked'
    })
    await expect(
      verifySecondFactor(7, { kind: 'backup', code: '123456' }, ctx)
    ).resolves.toEqual({ ok: false, reason: 'locked' })

    expect(findUniqueMock).not.toHaveBeenCalled()
    expect(setKvIfAbsentMock).not.toHaveBeenCalled()
  })

  it('fails closed when the budget cannot be reserved', async () => {
    const error = new Error('redis unavailable')
    reserveAttemptMock.mockRejectedValue(error)

    await expect(verifySecondFactor(7, totp(), ctx)).resolves.toEqual({
      ok: false,
      reason: 'unavailable'
    })
    expect(findUniqueMock).not.toHaveBeenCalled()
    expect(kunLog).toHaveBeenCalledExactlyOnceWith(
      'auth.dependency_failed',
      { stage: 'second_factor_reserve' },
      error
    )
  })

  it('keeps the reservation charged for a wrong or replayed code', async () => {
    await expect(
      verifySecondFactor(7, { kind: 'totp', code: '000000' }, ctx)
    ).resolves.toEqual({ ok: false, reason: 'invalid' })

    setKvIfAbsentMock.mockResolvedValue(false)
    await expect(verifySecondFactor(7, totp(), ctx)).resolves.toEqual({
      ok: false,
      reason: 'replayed'
    })

    expect(settleSuccessMock).not.toHaveBeenCalled()
  })

  it('fails closed when the stored secret cannot be opened', async () => {
    findUniqueMock.mockResolvedValue({
      ...enabledUser,
      two_factor_secret: totpBox.seal(SECRET).slice(0, -2)
    })

    await expect(verifySecondFactor(7, totp(), ctx)).resolves.toEqual({
      ok: false,
      reason: 'unavailable'
    })
    expect(settleSuccessMock).not.toHaveBeenCalled()
  })

  it('fails closed when the used time step cannot be recorded', async () => {
    setKvIfAbsentMock.mockRejectedValue(new Error('redis unavailable'))

    await expect(verifySecondFactor(7, totp(), ctx)).resolves.toEqual({
      ok: false,
      reason: 'unavailable'
    })
    expect(settleSuccessMock).not.toHaveBeenCalled()
  })

  it.each([
    ['2FA is not enabled', { ...enabledUser, enable_2fa: false }],
    ['the secret is empty', { ...enabledUser, two_factor_secret: '' }],
    ['the user is gone', null]
  ])('treats a TOTP code as wrong when %s', async (_, user) => {
    findUniqueMock.mockResolvedValue(user)

    await expect(verifySecondFactor(7, totp(), ctx)).resolves.toEqual({
      ok: false,
      reason: 'invalid'
    })
    expect(setKvIfAbsentMock).not.toHaveBeenCalled()
    expect(settleSuccessMock).not.toHaveBeenCalled()
  })

  // 备份码在这里只校验: 它由随后的状态变更在自己的事务里消费, 变更没做成就不该作废
  it('accepts a backup code that is on file without using it up', async () => {
    findUniqueMock.mockResolvedValue({
      ...enabledUser,
      two_factor_backup: [
        hashTwoFactorBackupCode('0123456789'),
        // 还没迁成哈希的存量明文
        '654321'
      ]
    })

    for (const code of ['0123456789', '654321']) {
      await expect(
        verifySecondFactor(7, { kind: 'backup', code }, ctx)
      ).resolves.toEqual({ ok: true })
    }

    // 只读了库: 没有任何写入的入口被调用
    expect(findUniqueMock).toHaveBeenCalledTimes(2)
    expect(settleSuccessMock).toHaveBeenCalledTimes(2)
    expect(setKvIfAbsentMock).not.toHaveBeenCalled()
  })

  it('keeps the reservation charged for a wrong backup code', async () => {
    findUniqueMock.mockResolvedValue({
      ...enabledUser,
      two_factor_backup: [hashTwoFactorBackupCode('0123456789')]
    })

    await expect(
      verifySecondFactor(7, { kind: 'backup', code: '123456' }, ctx)
    ).resolves.toEqual({ ok: false, reason: 'invalid' })
    expect(settleSuccessMock).not.toHaveBeenCalled()
  })

  it('does not take a backup code of an account without 2FA', async () => {
    findUniqueMock.mockResolvedValue({
      ...enabledUser,
      enable_2fa: false,
      two_factor_backup: [hashTwoFactorBackupCode('0123456789')]
    })

    await expect(
      verifySecondFactor(7, { kind: 'backup', code: '0123456789' }, ctx)
    ).resolves.toEqual({ ok: false, reason: 'invalid' })
  })

  it('still succeeds when the counters cannot be cleared afterwards', async () => {
    settleSuccessMock.mockRejectedValue(new Error('redis unavailable'))

    await expect(verifySecondFactor(7, totp(), ctx)).resolves.toEqual({
      ok: true
    })
  })

  it('lets a database failure surface instead of reporting a wrong code', async () => {
    findUniqueMock.mockRejectedValue(new Error('connection lost'))

    await expect(
      verifySecondFactor(7, { kind: 'backup', code: '123456' }, ctx)
    ).rejects.toThrow('connection lost')
  })
})

describe('verifyEnrollmentCode', () => {
  it('checks the pending secret it is given under the same budget and replay registry', async () => {
    await expect(
      verifyEnrollmentCode(7, SECRET, referenceCode(SECRET, STEP), { ip: '' })
    ).resolves.toEqual({ ok: true })

    const [dims] = reserveAttemptMock.mock.calls[0]
    expect(dims.map((dim: { key: string }) => dim.key)).toEqual([
      'auth:stepup:2fa:uid:7'
    ])
    expect(findUniqueMock).not.toHaveBeenCalled()
    expect(setKvIfAbsentMock).toHaveBeenCalledWith(
      `auth:totp:used:7:${STEP}`,
      '1',
      120
    )
    expect(settleSuccessMock).toHaveBeenCalledTimes(1)
  })

  it('rejects a wrong code without settling', async () => {
    await expect(
      verifyEnrollmentCode(7, SECRET, '000000', { ip: '' })
    ).resolves.toEqual({ ok: false, reason: 'invalid' })
    expect(settleSuccessMock).not.toHaveBeenCalled()
  })
})

describe('issuing', () => {
  it('creates a key an authenticator app can use', () => {
    const key = createTotpKey('TouchGal', 'tester')

    expect(key.secret).toMatch(/^[A-Z2-7]{16}$/)
    const url = new URL(key.url)
    expect(url.protocol).toBe('otpauth:')
    expect(url.searchParams.get('secret')).toBe(key.secret)
    expect(url.searchParams.get('issuer')).toBe('TouchGal')
    expect(decodeURIComponent(url.pathname)).toContain('TouchGal:tester')
    // 新密钥算出来的码能被自己的校验接受
    expect(
      matchTotpStep(key.secret, referenceCode(key.secret, STEP), NOW)
    ).toBe(STEP)
    // 落库的是密文, 明文只在 secret 与 url 里给用户看一次
    expect(key.stored).toMatch(/^gcm:/)
    expect(key.stored).not.toContain(key.secret)
    expect(totpBox.open(key.stored)).toBe(key.secret)
  })

  it('returns ten 10-digit backup codes and stores only their hashes', () => {
    const codes = issueBackupCodes()

    expect(codes.plain).toHaveLength(10)
    expect(new Set(codes.plain).size).toBe(10)
    expect(codes.plain.every((code) => /^\d{10}$/.test(code))).toBe(true)
    expect(codes.stored).toEqual(codes.plain.map(hashTwoFactorBackupCode))
    expect(codes.stored.every((code) => /^h1:[0-9a-f]{64}$/.test(code))).toBe(
      true
    )
  })
})
