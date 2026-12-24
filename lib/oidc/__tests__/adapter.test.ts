import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errors } from 'oidc-provider'

// lib/oidc/adapter.ts 的 consume 与 ReplayDetection 登记在 mock 掉的 Redis 上: 拒绝时抛哪一类
// 错误 (输掉并发的请求拿到协议里的 400)、Redis 出错原样抛出。原子性只在真 Redis 上测得出来,
// 见同目录的 adapter.redis.test.ts

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({})
)
vi.mock('~/lib/redis', () => ({
  delKv: vi.fn(),
  delKvs: vi.fn(),
  evalKvScript: vi.fn(),
  getKv: vi.fn(),
  getKvSetMembers: vi.fn(),
  setKvIfAbsent: vi.fn(),
  setKvsAndAddKvSetMembers: vi.fn()
}))

import {
  evalKvScript,
  getKv,
  setKvIfAbsent,
  setKvsAndAddKvSetMembers
} from '~/lib/redis'
import { createOidcAdapter } from '~/lib/oidc/adapter'

const code = {
  jti: 'c1',
  kind: 'AuthorizationCode',
  iat: 1_900_000_000,
  exp: 1_900_000_600,
  accountId: '7',
  scope: 'openid'
}
const raw = JSON.stringify(code)

beforeEach(() => {
  vi.resetAllMocks()
})

describe('OIDC adapter consume', () => {
  it('marks an unconsumed entry by swapping exactly the value it read', async () => {
    vi.mocked(getKv).mockResolvedValue(raw)
    vi.mocked(evalKvScript).mockResolvedValue(1)

    await createOidcAdapter('AuthorizationCode').consume('c1')

    expect(evalKvScript).toHaveBeenCalledTimes(1)
    const [, keys, args] = vi.mocked(evalKvScript).mock.calls[0]
    expect(keys).toEqual(['oidc:AuthorizationCode:c1'])
    expect(args[0]).toBe(raw)
    expect(JSON.parse(String(args[1]))).toEqual({
      ...code,
      consumed: expect.any(Number)
    })
    expect(setKvsAndAddKvSetMembers).not.toHaveBeenCalled()
  })

  it.each([
    ['the swap finds another value or no key', raw, 0],
    [
      'the entry is already consumed',
      JSON.stringify({ ...code, consumed: 1 }),
      1
    ],
    ['the key is gone', null, 1]
  ])('rejects with invalid_grant when %s', async (_label, stored, swapped) => {
    vi.mocked(getKv).mockResolvedValue(stored)
    vi.mocked(evalKvScript).mockResolvedValue(swapped)

    const result = createOidcAdapter('AuthorizationCode').consume('c1')

    await expect(result).rejects.toBeInstanceOf(errors.InvalidGrant)
    await expect(result).rejects.toMatchObject({
      statusCode: 400,
      error: 'invalid_grant',
      expose: true
    })
    expect(setKvsAndAddKvSetMembers).not.toHaveBeenCalled()
  })

  // 与 actions/authorization/respond.js 顺序路径上「已用过」的错误一字不差
  it('rejects a pushed authorization request with invalid_request_uri', async () => {
    vi.mocked(getKv).mockResolvedValue(raw)
    vi.mocked(evalKvScript).mockResolvedValue(0)

    await expect(
      createOidcAdapter('PushedAuthorizationRequest').consume('c1')
    ).rejects.toMatchObject({
      statusCode: 400,
      error: 'invalid_request_uri',
      error_description: 'request_uri is invalid, expired, or was already used'
    })
  })

  it('lets Redis errors through as they are', async () => {
    const adapter = createOidcAdapter('RefreshToken')
    const down = new Error('Connection is closed.')

    vi.mocked(getKv).mockRejectedValueOnce(down)
    await expect(adapter.consume('c1')).rejects.toBe(down)

    vi.mocked(getKv).mockResolvedValueOnce(raw)
    vi.mocked(evalKvScript).mockRejectedValueOnce(down)
    await expect(adapter.consume('c1')).rejects.toBe(down)
  })
})

describe('OIDC adapter ReplayDetection upsert', () => {
  const entry = { jti: 'r1', kind: 'ReplayDetection', iss: 'rp', exp: 1 }

  it('registers only when absent and rejects an existing entry with invalid_request', async () => {
    const adapter = createOidcAdapter('ReplayDetection')

    vi.mocked(setKvIfAbsent).mockResolvedValueOnce(true)
    await adapter.upsert('r1', entry, 601)
    expect(setKvIfAbsent).toHaveBeenCalledWith(
      'oidc:ReplayDetection:r1',
      JSON.stringify(entry),
      601
    )

    vi.mocked(setKvIfAbsent).mockResolvedValueOnce(false)
    await expect(adapter.upsert('r1', entry, 601)).rejects.toMatchObject({
      statusCode: 400,
      error: 'invalid_request'
    })
    expect(setKvsAndAddKvSetMembers).not.toHaveBeenCalled()

    // 别的模型照旧覆盖写
    await createOidcAdapter('AuthorizationCode').upsert('c1', code, 600)
    expect(setKvsAndAddKvSetMembers).toHaveBeenCalledTimes(1)
    expect(setKvIfAbsent).toHaveBeenCalledTimes(2)
  })
})
