import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KunEnvError, assertServerEnv, kunServerEnv } from '~/config/env.server'
import { kunValidEnv } from '~/validations/__tests__/envFixture'

const SERVER_OPTIONAL_KEYS = [
  'REDIS_PASSWORD',
  'OIDC_ISSUER',
  'OIDC_JWKS',
  'OIDC_COOKIE_KEYS',
  'OIDC_SECRET_ENC_KEY',
  'KUN_BANGUMI_TOKEN',
  'KUN_DB_POOL_MAX',
  'name',
  'NODE_APP_INSTANCE',
  'KUN_ENABLE_CRON',
  'KUN_PATCH_DETAIL_CACHE',
  'KUN_VISUAL_NOVEL_TEST_SITE_LABEL',
  'MODERATION_AI_BASE_URL',
  'MEILISEARCH_HOST',
  'KUN_MEILISEARCH_ENABLED'
]

// 本机的 .env 可能经别的模块的 dotenv 进了 process.env: 先把可选键清掉, 再铺一份完整的摆设环境
beforeEach(() => {
  for (const key of SERVER_OPTIONAL_KEYS) {
    vi.stubEnv(key, undefined)
  }
  for (const [key, value] of Object.entries(kunValidEnv)) {
    vi.stubEnv(key, value)
  }
})

afterEach(() => {
  vi.unstubAllEnvs()
})

const errorOf = (run: () => unknown) => {
  try {
    run()
  } catch (error) {
    return error
  }
  return null
}

describe('kunServerEnv: 按组解析当前进程的环境', () => {
  it('返回 schema 转换后的值: 端口是数字, 空密码是 undefined', () => {
    vi.stubEnv('REDIS_PORT', '6380')
    vi.stubEnv('REDIS_PASSWORD', '')
    expect(kunServerEnv.redis()).toEqual({
      host: '127.0.0.1',
      port: 6380,
      password: undefined
    })
  })

  it('每次调用都现读: 改了环境立刻生效, 不需要复位', () => {
    expect(kunServerEnv.auth().jwtSecret).toBe('secret')
    vi.stubEnv('JWT_SECRET', 'rotated')
    expect(kunServerEnv.auth().jwtSecret).toBe('rotated')
    vi.stubEnv('JWT_SECRET', undefined)
    expect(() => kunServerEnv.auth()).toThrow(KunEnvError)
  })

  it('一组只依赖自己的键: 别的组缺键不影响它', () => {
    vi.stubEnv('JWT_SECRET', undefined)
    vi.stubEnv('KUN_DATABASE_URL', undefined)
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_HOST', undefined)
    expect(kunServerEnv.redis().host).toBe('127.0.0.1')
    expect(kunServerEnv.imageBed()).toEqual({ url: 'https://img.moyu.moe' })
    expect(() => kunServerEnv.email()).toThrow(KunEnvError)
  })

  it('失败的消息只有分组、键名与原因, 不带取值', () => {
    vi.stubEnv('KUN_CAP_SECRET', 'too-short-cap-secret')
    vi.stubEnv('JWT_AUD', undefined)
    const error = errorOf(() => kunServerEnv.auth())
    expect(error).toBeInstanceOf(KunEnvError)
    const { message, issues } = error as KunEnvError
    expect(message).toContain('[auth] KUN_CAP_SECRET')
    expect(message).toContain('[auth] JWT_AUD')
    expect(message).not.toContain('too-short-cap-secret')
    expect(issues.map((issue) => issue.key).sort()).toEqual([
      'JWT_AUD',
      'KUN_CAP_SECRET'
    ])

    vi.stubEnv('REDIS_PORT', 'redis-port-garbage')
    expect(
      (errorOf(() => kunServerEnv.redis()) as KunEnvError).message
    ).not.toContain('redis-port-garbage')
  })

  it('oidc: 没配 issuer 回退到本地地址, 空串的 JWKS 与 cookie 密钥当作没配', () => {
    vi.stubEnv('OIDC_JWKS', '')
    vi.stubEnv('OIDC_COOKIE_KEYS', '')
    expect(kunServerEnv.oidc()).toEqual({
      issuer: 'http://127.0.0.1:3000/oidc',
      jwks: undefined,
      cookieKeys: undefined
    })

    vi.stubEnv('OIDC_ISSUER', 'https://www.moyu.moe/oidc')
    vi.stubEnv('OIDC_JWKS', '{"keys":[]}')
    vi.stubEnv('OIDC_COOKIE_KEYS', 'a, b')
    vi.stubEnv('OIDC_SECRET_ENC_KEY', 'k'.repeat(32))
    expect(kunServerEnv.oidc()).toEqual({
      issuer: 'https://www.moyu.moe/oidc',
      jwks: '{"keys":[]}',
      cookieKeys: 'a, b'
    })
  })

  it('dbPool: 上限不设时回落到 10, 设了是数字; PM2 的身份原样带出; 不依赖库地址', () => {
    vi.stubEnv('KUN_DATABASE_URL', undefined)
    expect(kunServerEnv.dbPool()).toEqual({
      max: 10,
      pm2Name: undefined,
      pm2Instance: undefined
    })

    vi.stubEnv('KUN_DB_POOL_MAX', '20')
    vi.stubEnv('name', 'kun-touchgal-next')
    vi.stubEnv('NODE_APP_INSTANCE', '3')
    expect(kunServerEnv.dbPool()).toEqual({
      max: 20,
      pm2Name: 'kun-touchgal-next',
      pm2Instance: '3'
    })

    vi.stubEnv('KUN_DB_POOL_MAX', '0')
    expect(
      (errorOf(() => kunServerEnv.dbPool()) as KunEnvError).issues.map(
        ({ group, key }) => `${group}.${key}`
      )
    ).toEqual(['dbPool.KUN_DB_POOL_MAX'])
  })

  it.each([
    [undefined, null],
    ['', null],
    ['   ', null],
    ['  tok  ', 'tok']
  ])('bangumi: 令牌 %j 归一为 %j', (raw, token) => {
    vi.stubEnv('KUN_BANGUMI_TOKEN', raw)
    expect(kunServerEnv.bangumi()).toEqual({ token })
  })
})

describe('assertServerEnv: 进程启动时的闸门', () => {
  it('完整的环境通过, 返回可选功能的开关状态', () => {
    expect(assertServerEnv()).toEqual({
      oidc: 'off',
      bangumi: 'anonymous',
      dbPoolMax: 10
    })

    vi.stubEnv('OIDC_JWKS', '{"keys":[]}')
    vi.stubEnv('OIDC_SECRET_ENC_KEY', 'k'.repeat(32))
    vi.stubEnv('KUN_BANGUMI_TOKEN', 'tok')
    vi.stubEnv('KUN_DB_POOL_MAX', '20')
    expect(assertServerEnv()).toEqual({
      oidc: 'on',
      bangumi: 'token',
      dbPoolMax: 20
    })
  })

  it('把所有分组的问题一次报全, 含不建访问器的分组', () => {
    vi.stubEnv('JWT_SECRET', undefined)
    vi.stubEnv('KUN_DATABASE_URL', 'not a url')
    vi.stubEnv('KUN_VISUAL_NOVEL_S3_STORAGE_REGION', undefined)
    vi.stubEnv('KUN_MEILISEARCH_ENABLED', 'yes')
    const error = errorOf(assertServerEnv) as KunEnvError
    expect(error).toBeInstanceOf(KunEnvError)
    expect(
      error.issues.map(({ group, key }) => `${group}.${key}`).sort()
    ).toEqual([
      'auth.JWT_SECRET',
      'db.KUN_DATABASE_URL',
      'meili.KUN_MEILISEARCH_ENABLED',
      's3.KUN_VISUAL_NOVEL_S3_STORAGE_REGION'
    ])
    expect(error.message).not.toContain('not a url')
  })

  it('OIDC 启用却缺 KEK 时不放行', () => {
    vi.stubEnv('OIDC_JWKS', '{"keys":[]}')
    expect(
      (errorOf(assertServerEnv) as KunEnvError).issues.map(({ key }) => key)
    ).toEqual(['OIDC_SECRET_ENC_KEY'])
  })

  // 构建期内联的公开键与只给 next.config 的键在运行期缺了也照常启动: 它们的值已经在包里
  it('不管公开键与构建键', () => {
    vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD', undefined)
    vi.stubEnv('NEXT_PUBLIC_KUN_VISUAL_NOVEL_S3_STORAGE_URL', undefined)
    vi.stubEnv('KUN_VISUAL_NOVEL_IMAGE_BED_HOST', undefined)
    expect(() => assertServerEnv()).not.toThrow()
  })
})
