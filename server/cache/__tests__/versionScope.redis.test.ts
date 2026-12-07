import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  contractSubjectId,
  openRedisContract,
  redisContractUrl
} from '~/lib/__tests__/redisContract'
import type { RedisContract } from '~/lib/__tests__/redisContract'

// 版本策略在真 Redis 上的语义 (运行方式见 lib/__tests__/redisContract.ts): expiring 的铸造与失效
// 真的带上 TTL、并发铸造只有一个胜者; persistent 的失效不带 TTL (volatile-lfu 下不会被驱逐)

describe.skipIf(!redisContractUrl)('version scopes on real Redis', () => {
  const TTL = 3600
  let kv: RedisContract
  let scopes: typeof import('~/server/cache/versionScope')
  let createdKeys: string[] = []

  beforeAll(async () => {
    kv = await openRedisContract()
    scopes = await import('~/server/cache/versionScope')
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

  const keyFor = (name: string) => {
    const key = `t57:contract:${name}:${contractSubjectId()}`
    createdKeys.push(key)
    return key
  }

  it('expiring 缺失时铸造带 TTL 的随机版本, 之后的读者读到同一个', async () => {
    const scope = scopes.kunVersionScope(
      keyFor('expiring'),
      scopes.kunExpiringVersion(TTL)
    )

    const minted = await scopes.readKunVersion(scope)

    expect(minted).toMatch(/^[0-9a-f-]{36}$/)
    expect(await kv.get(scope.key)).toBe(minted)
    const ttl = await kv.ttl(scope.key)
    expect(ttl).toBeGreaterThan(0)
    expect(ttl).toBeLessThanOrEqual(TTL)
    expect(await scopes.readKunVersion(scope)).toBe(minted)
  })

  it('并发撞上缺失: 所有读者拿到同一个版本', async () => {
    const scope = scopes.kunVersionScope(
      keyFor('race'),
      scopes.kunExpiringVersion(TTL)
    )

    const versions = await Promise.all(
      Array.from({ length: 20 }, () => scopes.readKunVersion(scope))
    )

    expect(new Set(versions).size).toBe(1)
    expect(versions[0]).toBe(await kv.get(scope.key))
  })

  it('失效: expiring 写新版本并带 TTL, persistent 写新版本不带 TTL', async () => {
    const expiring = scopes.kunVersionScope(
      keyFor('bump-e'),
      scopes.kunExpiringVersion(TTL)
    )
    const persistent = scopes.kunVersionScope(
      keyFor('bump-p'),
      scopes.KUN_PERSISTENT_VERSION
    )
    await kv.set(expiring.key, 'old')
    await kv.set(persistent.key, 'old')

    await scopes.bumpKunVersions([expiring, persistent])

    expect(await kv.get(expiring.key)).not.toBe('old')
    expect(await kv.ttl(expiring.key)).toBeGreaterThan(0)
    expect(await kv.get(persistent.key)).not.toBe('old')
    expect(await kv.ttl(persistent.key)).toBe(-1)
  })

  it('一组作用域一次读出: persistent 缺失回落 "0", 不写入', async () => {
    const present = scopes.kunVersionScope(
      keyFor('mget-a'),
      scopes.KUN_PERSISTENT_VERSION
    )
    const missing = scopes.kunVersionScope(
      keyFor('mget-b'),
      scopes.KUN_PERSISTENT_VERSION
    )
    await kv.set(present.key, 'v1')

    expect(await scopes.readKunVersions([present, missing])).toEqual([
      'v1',
      '0'
    ])
    expect(await kv.get(missing.key)).toBeNull()
  })
})
