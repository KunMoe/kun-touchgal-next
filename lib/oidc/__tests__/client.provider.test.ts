import { generateKeyPairSync } from 'node:crypto'
import { createServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errors } from 'oidc-provider'
import { OIDC_CLIENT_GRANT_TYPES, OIDC_CLIENT_SCOPES } from '~/constants/oidc'
import { encryptClientSecret } from '~/lib/oidc/secret'
import { getOidcProvider } from '~/lib/oidc/provider'
import { oidcClientCreateSchema } from '~/validations/oidc'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'

// 用本站真实的 provider 配置与 Client 适配器核对两件事: 后台存得进去的客户端上游一定载得出来
// (上游到载入时才校验元数据, 不合规就是这个客户端的登录全部中断), 以及换了密钥之后旧的立即不认

const { clientFirst } = vi.hoisted(() => ({ clientFirst: vi.fn() }))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    oidc_client: { first: clientFirst }
  })
)
vi.mock('~/lib/redis', () => ({
  delKv: vi.fn(),
  delKvs: vi.fn(),
  evalKvScript: vi.fn(),
  getKv: vi.fn(async () => null),
  getKvSetMembers: vi.fn(async () => []),
  setKvIfAbsent: vi.fn(),
  setKvsAndAddKvSetMembers: vi.fn()
}))

const CLIENT_ID = 'touchgal_0011223344556677'

const signingKey = generateKeyPairSync('rsa', {
  modulusLength: 2048
}).privateKey.export({ format: 'jwk' })

const form = {
  client_name: 'app',
  redirect_uris: ['https://app.example/callback'],
  post_logout_redirect_uris: [] as string[],
  scopes: ['openid'] as string[],
  grant_types: ['authorization_code'] as string[],
  token_endpoint_auth_method: 'client_secret_basic',
  is_first_party: false
}

const store = (fields: Partial<typeof form>, secret = 'secret') =>
  clientFirst.mockResolvedValue({
    ...form,
    ...fields,
    client_id: CLIENT_ID,
    client_secret: encryptClientSecret(secret),
    response_types: ['code'],
    disabled: false
  })

const accepts = (fields: Partial<typeof form>) =>
  oidcClientCreateSchema.safeParse({ ...form, ...fields }).success

beforeEach(() => {
  vi.stubEnv('OIDC_JWKS', JSON.stringify({ keys: [signingKey] }))
  vi.stubEnv('OIDC_COOKIE_KEYS', 'test-cookie-key')
  vi.stubEnv('OIDC_SECRET_ENC_KEY', 'k'.repeat(32))
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('后台校验放行的客户端, 上游都载得出来', () => {
  it.each([
    ['全部 scope', { scopes: [...OIDC_CLIENT_SCOPES] }],
    ['全部授权类型', { grant_types: [...OIDC_CLIENT_GRANT_TYPES] }],
    [
      'client_secret_post',
      { token_endpoint_auth_method: 'client_secret_post' }
    ],
    ['公开应用', { token_endpoint_auth_method: 'none' }],
    [
      'https 与回环 http 的地址',
      {
        redirect_uris: [
          'https://app.example/callback?a=1',
          'http://localhost:8080/callback',
          'http://127.0.0.1:8080/callback',
          'http://[::1]:8080/callback'
        ],
        post_logout_redirect_uris: [
          'https://app.example/',
          'http://[::1]:8080/'
        ]
      }
    ]
  ])('%s', async (_label, fields) => {
    expect(accepts(fields)).toBe(true)
    store(fields)

    await expect(
      getOidcProvider().Client.find(CLIENT_ID)
    ).resolves.toMatchObject({ clientId: CLIENT_ID })
  })

  it.each([
    ['带 # 的回调', { redirect_uris: ['https://app.example/callback#x'] }],
    ['自定义协议的回调', { redirect_uris: ['com.example.app:/callback'] }],
    [
      '带 # 的登出回调',
      { post_logout_redirect_uris: ['https://app.example/#x'] }
    ],
    ['不认识的 scope', { scopes: ['openid', 'address'] }],
    ['不认识的授权类型', { grant_types: ['client_credentials'] }]
  ])('上游拒收的, 后台也不放行: %s', async (_label, fields) => {
    store(fields)
    await expect(
      getOidcProvider().Client.find(CLIENT_ID)
    ).rejects.toBeInstanceOf(errors.InvalidClientMetadata)

    expect(accepts(fields)).toBe(false)
  })
})

describe('重置密钥之后', () => {
  let server: Server
  let base: string

  beforeEach(async () => {
    const callback = getOidcProvider().callback()
    server = createServer((req, res) => {
      void callback(req, res)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve))
  })

  // 授权码是假的: 客户端认证排在它前面, 过了认证才会走到 invalid_grant
  const exchange = async (secret: string) => {
    const res = await fetch(`${base}/token`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${CLIENT_ID}:${secret}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: 'missing',
        redirect_uri: form.redirect_uris[0]
      })
    })
    const { error } = (await res.json()) as { error: string }
    return { status: res.status, error }
  }

  const PASSED = { status: 400, error: 'invalid_grant' }
  const REJECTED = { status: 401, error: 'invalid_client' }

  // 上游在进程里缓存客户端: 缓存不能让旧密钥继续有效
  it('旧密钥立即回 401, 新密钥通过, client_id 不变', async () => {
    store({}, 'old-secret')
    expect(await exchange('old-secret')).toEqual(PASSED)

    store({}, 'new-secret')
    expect(await exchange('old-secret')).toEqual(REJECTED)
    expect(await exchange('new-secret')).toEqual(PASSED)
  })
})
