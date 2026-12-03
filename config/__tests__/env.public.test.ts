import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  kunConfiguredSiteOrigins,
  kunIsDev,
  kunS3PublicUrl,
  kunSiteOrigin
} from '~/config/env.public'

const DEV = 'http://127.0.0.1:3000'
const PROD = 'https://www.kun.test'

const stubAddresses = (dev: string | undefined, prod: string | undefined) => {
  vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV', dev)
  vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD', prod)
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('kunSiteOrigin: 本实例的部署源', () => {
  it('development 取 DEV', () => {
    vi.stubEnv('NODE_ENV', 'development')
    stubAddresses(DEV, PROD)
    expect(kunIsDev()).toBe(true)
    expect(kunSiteOrigin()).toBe(DEV)
  })

  it.each(['production', 'test'])('%s 取 PROD', (nodeEnv) => {
    vi.stubEnv('NODE_ENV', nodeEnv)
    stubAddresses(DEV, PROD)
    expect(kunIsDev()).toBe(false)
    expect(kunSiteOrigin()).toBe(PROD)
  })

  // 生产上 DEV 允许留空 (validations/env-schema.ts): 不回落到 DEV, 也不拿它凑数
  it('生产上没配 DEV 不影响取值', () => {
    vi.stubEnv('NODE_ENV', 'production')
    stubAddresses(undefined, PROD)
    expect(kunSiteOrigin()).toBe(PROD)
  })

  it('调用时才读: stubEnv 之后立刻生效, 不必重新加载模块', () => {
    vi.stubEnv('NODE_ENV', 'production')
    stubAddresses(DEV, PROD)
    expect(kunSiteOrigin()).toBe(PROD)
    vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD', 'https://mirror.kun.test')
    expect(kunSiteOrigin()).toBe('https://mirror.kun.test')
    vi.stubEnv('NODE_ENV', 'development')
    expect(kunSiteOrigin()).toBe(DEV)
  })

  it('原样取配置里的值, 不做归一', () => {
    vi.stubEnv('NODE_ENV', 'production')
    stubAddresses(undefined, 'https://www.kun.test/')
    expect(kunSiteOrigin()).toBe('https://www.kun.test/')
  })
})

describe('kunConfiguredSiteOrigins: CSRF 白名单的两个候选', () => {
  it('两个都配了就都给, 不看当前环境', () => {
    stubAddresses(DEV, PROD)
    vi.stubEnv('NODE_ENV', 'production')
    expect(kunConfiguredSiteOrigins()).toEqual([DEV, PROD])
    vi.stubEnv('NODE_ENV', 'development')
    expect(kunConfiguredSiteOrigins()).toEqual([DEV, PROD])
  })

  it.each([
    [undefined, PROD, [PROD]],
    ['', PROD, [PROD]],
    [DEV, undefined, [DEV]],
    [DEV, '', [DEV]],
    [undefined, undefined, []],
    ['', '', []]
  ])('缺失与空串不算: DEV=%j PROD=%j', (dev, prod, expected) => {
    stubAddresses(dev, prod)
    expect(kunConfiguredSiteOrigins()).toEqual(expected)
  })
})

describe('kunS3PublicUrl: 资源桶的公开地址', () => {
  it('原样返回配置的值, 没配是 undefined', () => {
    vi.stubEnv(
      'NEXT_PUBLIC_KUN_VISUAL_NOVEL_S3_STORAGE_URL',
      'https://bucket.kun.test/'
    )
    expect(kunS3PublicUrl()).toBe('https://bucket.kun.test/')
    vi.stubEnv('NEXT_PUBLIC_KUN_VISUAL_NOVEL_S3_STORAGE_URL', undefined)
    expect(kunS3PublicUrl()).toBeUndefined()
  })
})
