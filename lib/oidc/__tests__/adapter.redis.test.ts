import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import Provider, { errors } from 'oidc-provider'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import {
  openRedisContract,
  redisContractUrl
} from '~/lib/__tests__/redisContract'
import { REDIRECT_URI, startServer } from './_providerHarness'
import type { Server } from 'node:http'
import type { Adapter, AdapterPayload, JWK } from 'oidc-provider'
import type { RedisContract } from '~/lib/__tests__/redisContract'

// lib/oidc/adapter.ts 的 consume 与 ReplayDetection 登记在真 Redis 上的语义 (运行方式见
// lib/__tests__/redisContract.ts): 并发里只有一个成功、不续也不丢 TTL、不把删掉的键写回来,
// 以及输掉并发的请求经真实的 provider 拿到的应答。键都是本用例造的随机 id, 用完删掉

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({})
)
// 「读到之后、写回之前键被删掉」要插在 consume 的两步之间: getKv 默认就是真实现
vi.mock('~/lib/redis', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/lib/redis')>()
  return { ...actual, getKv: vi.fn(actual.getKv) }
})

const nowSeconds = () => Math.floor(Date.now() / 1000)

// parties 个调用都到了才一起放行; 有人没到 (被测路径回归) 两秒后也放行, 让断言而不是超时报出来
const barrier = (parties: number) => {
  let arrived = 0
  let release = () => {}
  const all = new Promise<void>((resolve) => {
    release = resolve
  })
  const timer = setTimeout(release, 2000)
  return async () => {
    arrived += 1
    if (arrived === parties) {
      clearTimeout(timer)
      release()
    }
    await all
  }
}

describe.skipIf(!redisContractUrl)('OIDC adapter on real Redis', () => {
  let kv: RedisContract
  let adapterFor: (name: string) => Adapter
  let getKv: (typeof import('~/lib/redis'))['getKv']
  let createdKeys: string[] = []

  beforeAll(async () => {
    kv = await openRedisContract()
    ;({ getKv } = await import('~/lib/redis'))
    const { createOidcAdapter } = await import('~/lib/oidc/adapter')
    adapterFor = (name) => createOidcAdapter(name)
  })

  afterEach(async () => {
    if (createdKeys.length) {
      await kv.del(...createdKeys)
    }
    createdKeys = []
  })

  afterAll(() => {
    kv?.close()
  })

  // 经 adapter 自己的 upsert 写入 (与线上同一形状); 带一个空数组: Lua 里 cjson 往返会把它变成 {}
  const seed = async (name: string, ttl: number, extra = {}) => {
    const id = randomUUID()
    const key = `oidc:${name}:${id}`
    const payload: AdapterPayload = {
      jti: id,
      kind: name,
      iat: nowSeconds(),
      accountId: '7',
      scope: 'openid',
      amr: [],
      ...extra
    }
    createdKeys.push(key)
    await adapterFor(name).upsert(id, payload, ttl)
    return { id, key, payload }
  }

  it('lets exactly one of many concurrent consumes through and keeps the TTL', async () => {
    const { id, key, payload } = await seed('AuthorizationCode', 600, {
      exp: nowSeconds() + 600
    })
    const adapter = adapterFor('AuthorizationCode')
    const before = await kv.pttl(key)

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => adapter.consume(id))
    )

    const after = await kv.pttl(key)
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.filter((r) => r.status === 'rejected')
    expect(rejected).toHaveLength(19)
    for (const result of rejected) {
      expect(result.reason).toBeInstanceOf(errors.InvalidGrant)
    }
    expect(JSON.parse((await kv.get(key)) ?? 'null')).toEqual({
      ...payload,
      consumed: expect.any(Number)
    })
    expect(after).toBeLessThanOrEqual(before)
    expect(before - after).toBeLessThan(1000)
    // 已消费的再来一次也是拒绝
    await expect(adapter.consume(id)).rejects.toBeInstanceOf(
      errors.InvalidGrant
    )
  })

  // 旧实现按 payload.exp 重算 TTL, 没有 exp 时兜底 600 秒: 把 30 秒的条目续成了 10 分钟
  it('keeps the remaining TTL even when the payload carries no exp', async () => {
    const { id, key } = await seed('RefreshToken', 30)

    await adapterFor('RefreshToken').consume(id)

    const ttl = await kv.pttl(key)
    expect(ttl).toBeGreaterThan(29_000)
    expect(ttl).toBeLessThanOrEqual(30_000)
  })

  it('does not write back a key destroyed between its read and its write', async () => {
    const { id, key } = await seed('AuthorizationCode', 600, {
      exp: nowSeconds() + 600
    })
    const adapter = adapterFor('AuthorizationCode')
    const realGetKv = vi.mocked(getKv).getMockImplementation()
    vi.mocked(getKv).mockImplementationOnce(async (k) => {
      const value = await realGetKv?.(k)
      await adapter.destroy(id)
      return value ?? null
    })

    const result = adapter.consume(id)
    await result.catch(() => undefined)

    expect(await kv.get(key)).toBeNull()
    await expect(result).rejects.toBeInstanceOf(errors.InvalidGrant)
  })

  it('rejects a missing key without creating it', async () => {
    const id = randomUUID()
    const key = `oidc:AuthorizationCode:${id}`
    createdKeys.push(key)

    await expect(
      adapterFor('AuthorizationCode').consume(id)
    ).rejects.toBeInstanceOf(errors.InvalidGrant)
    expect(await kv.get(key)).toBeNull()
  })

  it('registers a replay-detection entry once among concurrent upserts', async () => {
    const id = randomUUID()
    const key = `oidc:ReplayDetection:${id}`
    createdKeys.push(key)
    const adapter = adapterFor('ReplayDetection')
    const entry = { jti: id, kind: 'ReplayDetection', iss: 'rp' }

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => adapter.upsert(id, entry, 60))
    )

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    for (const result of results.filter((r) => r.status === 'rejected')) {
      expect(result.reason).toBeInstanceOf(errors.InvalidRequest)
    }
    expect(await kv.pttl(key)).toBeGreaterThan(59_000)
  })

  describe('token endpoint through the real provider', () => {
    const CLIENT_SECRET = 'secret'
    const BASIC = `Basic ${Buffer.from(`rp:${CLIENT_SECRET}`).toString('base64')}`
    const signingKey = generateKeyPairSync('rsa', {
      modulusLength: 2048
    }).privateKey.export({ format: 'jwk' }) as JWK
    let provider: Provider
    let server: Server
    let base: string
    let grantIds: string[] = []
    // 给 consume / ReplayDetection 登记插一道门: 两个并发请求都过了 provider 自己的检查才放行
    const gates: {
      consume?: () => Promise<void>
      replay?: () => Promise<void>
    } = {}

    beforeAll(async () => {
      provider = new Provider('http://127.0.0.1/', {
        adapter: (name: string) => {
          const inner = adapterFor(name)
          return {
            ...inner,
            consume: async (id: string) => {
              await gates.consume?.()
              return inner.consume(id)
            },
            upsert: async (id, payload, expiresIn) => {
              if (name === 'ReplayDetection') {
                await gates.replay?.()
              }
              return inner.upsert(id, payload, expiresIn)
            }
          }
        },
        clients: [
          {
            client_id: 'rp',
            client_secret: CLIENT_SECRET,
            redirect_uris: [REDIRECT_URI],
            grant_types: ['authorization_code'],
            response_types: ['code']
          },
          {
            client_id: 'rp-public',
            token_endpoint_auth_method: 'none',
            redirect_uris: [REDIRECT_URI],
            grant_types: ['authorization_code', 'refresh_token'],
            response_types: ['code']
          }
        ],
        jwks: { keys: [signingKey] },
        cookies: { keys: ['test-cookie-key'] },
        ttl: {
          AccessToken: 600,
          AuthorizationCode: 600,
          Grant: 600,
          IdToken: 600,
          Interaction: 600,
          RefreshToken: 600,
          Session: 600
        },
        features: { devInteractions: { enabled: false } },
        findAccount: (_ctx, id) => ({
          accountId: id,
          claims: () => ({ sub: id })
        })
      })
      ;({ server, base } = await startServer(provider))
    })

    afterEach(async () => {
      gates.consume = undefined
      gates.replay = undefined
      // 本用例签发的全部令牌都挂在这些 grant 下
      for (const grantId of grantIds) {
        await adapterFor('AccessToken').revokeByGrantId(grantId)
        await adapterFor('Grant').destroy(grantId)
      }
      grantIds = []
    })

    afterAll(async () => {
      await new Promise((resolve) => server.close(resolve))
    })

    const findClient = async (clientId: string) => {
      const client = await provider.Client.find(clientId)
      if (!client) {
        throw new Error(`static client ${clientId} not loaded`)
      }
      return client
    }

    const newGrant = async (clientId: string, scope: string) => {
      const grant = new provider.Grant({ clientId, accountId: '7' })
      grant.addOIDCScope(scope)
      const grantId = await grant.save()
      grantIds.push(grantId)
      return grantId
    }

    const issueCode = async () => {
      const client = await findClient('rp')
      const code = new provider.AuthorizationCode({
        client,
        accountId: '7',
        grantId: await newGrant('rp', 'openid'),
        scope: 'openid',
        redirectUri: REDIRECT_URI,
        gty: 'authorization_code'
      })
      return code.save()
    }

    const exchange = async (
      body: Record<string, string>,
      headers: Record<string, string> = {}
    ) => {
      const res = await fetch(`${base}/token`, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          ...headers
        },
        body: new URLSearchParams(body).toString()
      })
      return { status: res.status, body: (await res.json()) as object }
    }

    const byStatus = (outcomes: Array<{ status: number; body: object }>) =>
      outcomes.sort((a, b) => a.status - b.status)

    it('answers the losing concurrent code exchange with 400 invalid_grant', async () => {
      const code = await issueCode()
      gates.consume = barrier(2)

      const [won, lost] = byStatus(
        await Promise.all(
          [1, 2].map(() =>
            exchange(
              {
                grant_type: 'authorization_code',
                code,
                redirect_uri: REDIRECT_URI
              },
              { authorization: BASIC }
            )
          )
        )
      )

      expect(won.status).toBe(200)
      expect(won.body).toHaveProperty('access_token')
      expect(lost).toEqual({
        status: 400,
        body: {
          error: 'invalid_grant',
          error_description: 'grant request is invalid'
        }
      })
    })

    it('answers the losing concurrent refresh-token rotation with 400 invalid_grant', async () => {
      const client = await findClient('rp-public')
      const refreshToken = await new provider.RefreshToken({
        client,
        accountId: '7',
        grantId: await newGrant('rp-public', 'openid offline_access'),
        scope: 'openid offline_access',
        gty: 'authorization_code'
      }).save()
      gates.consume = barrier(2)

      const [won, lost] = byStatus(
        await Promise.all(
          [1, 2].map(() =>
            exchange({
              grant_type: 'refresh_token',
              refresh_token: refreshToken,
              client_id: 'rp-public'
            })
          )
        )
      )

      expect(won.status).toBe(200)
      expect(won.body).toHaveProperty('refresh_token')
      expect((won.body as { refresh_token: string }).refresh_token).not.toBe(
        refreshToken
      )
      expect(lost).toEqual({
        status: 400,
        body: {
          error: 'invalid_grant',
          error_description: 'grant request is invalid'
        }
      })
    })

    // 同一个 DPoP 证明并发带到两次换码上 (两个不同的授权码, 不碰 consume)
    it('answers a concurrently replayed DPoP proof with 400 invalid_request', async () => {
      const codes = [await issueCode(), await issueCode()]
      const { privateKey, publicKey } = await generateKeyPair('ES256')
      const jti = randomUUID()
      createdKeys.push(
        `oidc:ReplayDetection:${createHash('sha256').update(`rp${jti}`).digest('base64url')}`
      )
      const proof = await new SignJWT({ htm: 'POST', htu: `${base}/token` })
        .setProtectedHeader({
          alg: 'ES256',
          typ: 'dpop+jwt',
          jwk: await exportJWK(publicKey)
        })
        .setJti(jti)
        .setIssuedAt()
        .sign(privateKey)
      gates.replay = barrier(2)

      const [won, lost] = byStatus(
        await Promise.all(
          codes.map((code) =>
            exchange(
              {
                grant_type: 'authorization_code',
                code,
                redirect_uri: REDIRECT_URI
              },
              { authorization: BASIC, dpop: proof }
            )
          )
        )
      )

      expect(won.status).toBe(200)
      expect(won.body).toHaveProperty('token_type', 'DPoP')
      expect(lost).toEqual({
        status: 400,
        body: { error: 'invalid_request', error_description: 'replay detected' }
      })
    })
  })
})
