import { describe, expect, it } from 'vitest'
// 从无副作用的 env-schema import: dotenv-check 顶层缺 .env 即 process.exit(1),
// 会把无 .env 环境 (如 worktree 直跑 vitest) 的纯逻辑测试拖挂
import { envSchema, kunServerEnvSchemas } from '~/validations/env-schema'
import { kunValidEnv as validEnv } from './envFixture'

describe('envSchema: DEV 地址生产可留空、dev 必填', () => {
  it('production 下 DEV 键缺失通过', () => {
    expect(envSchema.safeParse(validEnv).success).toBe(true)
  })

  it('production 下 DEV 显式空串通过', () => {
    const result = envSchema.safeParse({
      ...validEnv,
      NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV: ''
    })
    expect(result.success).toBe(true)
  })

  it('development 下 DEV 空串被拒且 issue 指向该字段', () => {
    const result = envSchema.safeParse({
      ...validEnv,
      NODE_ENV: 'development',
      NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV: ''
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual([
        'NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV'
      ])
    }
  })

  it('development 下 DEV 键缺失被拒', () => {
    const result = envSchema.safeParse({
      ...validEnv,
      NODE_ENV: 'development'
    })
    expect(result.success).toBe(false)
  })

  it('development 下 DEV 为合法 URL 通过', () => {
    const result = envSchema.safeParse({
      ...validEnv,
      NODE_ENV: 'development',
      NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV: 'http://127.0.0.1:3000'
    })
    expect(result.success).toBe(true)
  })

  it('production 下 DEV 非空坏值仍被拒 (保留 1ee19f28 的收紧语义)', () => {
    const result = envSchema.safeParse({
      ...validEnv,
      NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV: 'localhost:3000'
    })
    expect(result.success).toBe(false)
  })
})

describe('envSchema: 不再必填的键', () => {
  it('没有读取者的 KUN_VISUAL_NOVEL_EMAIL_PORT 不在 schema 里, 写不写都通过', () => {
    expect(validEnv.KUN_VISUAL_NOVEL_EMAIL_PORT).toBeUndefined()
    expect(envSchema.safeParse(validEnv).success).toBe(true)
    expect(
      envSchema.safeParse({ ...validEnv, KUN_VISUAL_NOVEL_EMAIL_PORT: '587' })
        .success
    ).toBe(true)
  })

  it('KUN_VISUAL_NOVEL_SITE_URL 可缺, 写了仍须是 URL', () => {
    expect(validEnv.KUN_VISUAL_NOVEL_SITE_URL).toBeUndefined()
    expect(
      envSchema.safeParse({
        ...validEnv,
        KUN_VISUAL_NOVEL_SITE_URL: 'https://www.moyu.moe'
      }).success
    ).toBe(true)
    expect(
      envSchema.safeParse({ ...validEnv, KUN_VISUAL_NOVEL_SITE_URL: 'moyu' })
        .success
    ).toBe(false)
  })
})

describe('REDIS_PORT: 类型转换写在 schema 里', () => {
  const parsePort = (value: string | undefined) =>
    kunServerEnvSchemas.redis.safeParse({
      REDIS_HOST: '127.0.0.1',
      REDIS_PORT: value
    })

  it.each([
    ['6379', 6379],
    ['0', 0],
    ['65535', 65535]
  ])('%s 解析成数字 %d', (value, port) => {
    const result = parsePort(value)
    expect(result.success && result.data.port).toBe(port)
  })

  // parseInt 会把 '6379abc' 读成 6379、把 '' 读成 NaN 交给 ioredis: 现在都在校验时拒掉
  it.each([undefined, '', ' 6379', '6379abc', '-1', '1e3', '0x1F', '65536'])(
    '拒绝 %s',
    (value) => {
      expect(parsePort(value).success).toBe(false)
      expect(
        envSchema.safeParse({ ...validEnv, REDIS_PORT: value }).success
      ).toBe(false)
    }
  )

  it('空密码归一为 undefined (ioredis 把空串当成要发 AUTH)', () => {
    const result = kunServerEnvSchemas.redis.safeParse({
      REDIS_HOST: 'h',
      REDIS_PORT: '1',
      REDIS_PASSWORD: ''
    })
    expect(result.success && result.data).toEqual({
      host: 'h',
      port: 1,
      password: undefined
    })
  })
})

describe('KUN_DB_POOL_MAX: 每个进程的连接池上限', () => {
  const parseDb = (env: Record<string, string | undefined>) =>
    kunServerEnvSchemas.db.safeParse({
      KUN_DATABASE_URL: validEnv.KUN_DATABASE_URL,
      ...env
    })

  it('不设时取 10 (dev、构建、脚本)', () => {
    const result = parseDb({})
    expect(result.success && result.data.poolMax).toBe(10)
  })

  it.each([
    ['1', 1],
    ['20', 20],
    ['50', 50]
  ])('%s 解析成数字 %d', (value, poolMax) => {
    const result = parseDb({ KUN_DB_POOL_MAX: value })
    expect(result.success && result.data.poolMax).toBe(poolMax)
  })

  // 空串不当作没设: 写了这个键却没给值, 多半是算式或模板出了错, 不该悄悄退回 10
  it.each(['', ' 20', '20abc', '0', '51', '-1', '1.5', '1e1', '0x10'])(
    '拒绝 %j',
    (value) => {
      expect(parseDb({ KUN_DB_POOL_MAX: value }).success).toBe(false)
      expect(
        envSchema.safeParse({ ...validEnv, KUN_DB_POOL_MAX: value }).success
      ).toBe(false)
    }
  )

  it('PM2 的两个身份变量可缺, 空串当作没有', () => {
    const bare = parseDb({ name: '', NODE_APP_INSTANCE: '' })
    expect(bare.success && bare.data).toMatchObject({
      pm2Name: undefined,
      pm2Instance: undefined
    })
    const managed = parseDb({
      name: 'kun-touchgal-next',
      NODE_APP_INSTANCE: '0'
    })
    expect(managed.success && managed.data).toMatchObject({
      pm2Name: 'kun-touchgal-next',
      pm2Instance: '0'
    })
  })
})

// 进程启动时的闸门 (config/env.server.ts 的 assertServerEnv) 抛错即退出: 它能拒掉的环境, 构建期的
// envSchema 必须也拒, 否则构建通过的发布起不来。下面把完整环境逐键弄坏, 两边对照
describe('运行期各分组的规则是构建期 envSchema 的子集', () => {
  const groupsPass = (env: Record<string, string | undefined>) =>
    Object.values(kunServerEnvSchemas).every(
      (schema) => schema.safeParse(env).success
    )

  const optionalKeys = {
    NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV: 'http://127.0.0.1:3000',
    REDIS_PASSWORD: 'pw',
    OIDC_ISSUER: 'https://www.moyu.moe/oidc',
    OIDC_JWKS: '{"keys":[]}',
    OIDC_COOKIE_KEYS: 'a,b',
    OIDC_SECRET_ENC_KEY: 'k'.repeat(32),
    KUN_BANGUMI_TOKEN: 'token',
    KUN_DB_POOL_MAX: '20',
    name: 'kun-touchgal-next',
    NODE_APP_INSTANCE: '3',
    KUN_ENABLE_CRON: 'true',
    KUN_PATCH_DETAIL_CACHE: 'off',
    KUN_VISUAL_NOVEL_TEST_SITE_LABEL: 'noindex',
    MODERATION_AI_BASE_URL: 'https://api.example.com/v1',
    MEILISEARCH_HOST: 'http://127.0.0.1:7700',
    KUN_MEILISEARCH_ENABLED: 'true',
    KUN_VISUAL_NOVEL_SITE_URL: 'https://www.moyu.moe'
  }
  const fullEnv: Record<string, string | undefined> = {
    ...validEnv,
    ...optionalKeys
  }
  const mutations = Object.keys(fullEnv).flatMap((key) =>
    [undefined, '', ' ', 'x', '0', 'not a url', 'true'].map((value) => ({
      key,
      value,
      env: { ...fullEnv, [key]: value }
    }))
  )

  it('完整环境两边都通过', () => {
    expect(envSchema.safeParse(fullEnv).success).toBe(true)
    expect(groupsPass(fullEnv)).toBe(true)
  })

  it('envSchema 通过的环境, 每个分组都通过', () => {
    const escaped = mutations
      .filter(({ env }) => envSchema.safeParse(env).success && !groupsPass(env))
      .map(({ key, value }) => `${key}=${JSON.stringify(value)}`)
    expect(escaped).toEqual([])
    // 反静默: 弄坏的环境里确实有一批是两边都拒的, 不是 envSchema 恒真
    expect(
      mutations.filter(({ env }) => !groupsPass(env)).length
    ).toBeGreaterThan(40)
  })

  it('OIDC 启用却缺 KEK: 分组与 envSchema 报同一个键', () => {
    const env = { ...fullEnv, OIDC_SECRET_ENC_KEY: undefined }
    const group = kunServerEnvSchemas.oidc.safeParse(env)
    const whole = envSchema.safeParse(env)
    expect(group.success).toBe(false)
    expect(whole.success).toBe(false)
    expect(!group.success && group.error.issues[0].path).toEqual([
      'OIDC_SECRET_ENC_KEY'
    ])
    expect(!whole.success && whole.error.issues[0].path).toEqual([
      'OIDC_SECRET_ENC_KEY'
    ])
  })

  it('公开键与构建键不归运行期管: 缺了不影响任何分组', () => {
    const env = {
      ...fullEnv,
      NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD: undefined,
      NEXT_PUBLIC_KUN_VISUAL_NOVEL_S3_STORAGE_URL: undefined,
      KUN_VISUAL_NOVEL_IMAGE_BED_HOST: undefined,
      NODE_ENV: undefined
    }
    expect(envSchema.safeParse(env).success).toBe(false)
    expect(groupsPass(env)).toBe(true)
  })

  it('schema 里的每个键恰好属于 public / build / server 分组之一或是顶层的两个键', () => {
    const groupKeys = Object.values(kunServerEnvSchemas).flatMap((schema) =>
      Object.keys(
        (schema as { in?: { shape: object }; shape?: object }).in?.shape ??
          (schema as { shape: object }).shape
      )
    )
    expect(new Set(groupKeys).size).toBe(groupKeys.length)
    const whole = Object.keys(
      (envSchema as unknown as { shape: object }).shape
    ).sort()
    expect(
      [
        'NODE_ENV',
        'KUN_VISUAL_NOVEL_SITE_URL',
        'NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV',
        'NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD',
        'NEXT_PUBLIC_KUN_VISUAL_NOVEL_S3_STORAGE_URL',
        'KUN_VISUAL_NOVEL_IMAGE_BED_HOST',
        'KUN_NEXT_DIST_DIR',
        'KUN_DEPLOY_BUILD_SKIP_CHECKS',
        ...groupKeys
      ].sort()
    ).toEqual(whole)
  })
})
