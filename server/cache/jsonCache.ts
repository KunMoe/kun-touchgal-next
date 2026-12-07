import { delKv, getKv, setKv, setKvIfAbsent } from '~/lib/redis'
import { kunLog } from '~/lib/log.server'
import { kunCacheSingleflight, type KunCacheReadResult } from './singleflight'
import {
  kunRecordCacheOutcome,
  type KunCacheNamespace,
  type KunCacheOutcome
} from './stats'

// 读穿透的 JSON 缓存: 「读 → 解析 → 坏值删掉 → 读故障就直连不写 → 未命中回源再写 (或经单飞)」
// 只有这一份。Redis 出任何错都不让请求失败: 读故障直连数据库, 写与删失败只记日志。
// 键由各缓存模块自己拼 (前缀、各段顺序、哈希截断都在那里), 版本段从 ./versionScope 取;
// 这里不判断谁能进共享缓存, 准入由调用方决定: 不进的走 bypass, 键没算出来的传 null
interface KunJsonCacheSpec {
  readonly namespace: KunCacheNamespace
  readonly ttlSeconds: number
  // 未命中时是否只让一个请求回源、其余短暂等待后重读 (./singleflight)。必填: 各缓存照抄迁移前的现状
  readonly singleflight: boolean
}

export interface KunJsonCache<T> {
  // key 为 null: 键没算出来 (版本读故障), 直连回源、不写, 记 degraded。
  // 可以传还没读完版本的 Promise: 等版本读回来的时间算进这次读缓存的耗时
  getOrLoad: (
    key: string | null | Promise<string | null>,
    load: () => Promise<T>
  ) => Promise<T>
  // 准入拒绝 (这个视角按设计不进共享缓存): 直连回源, 记 direct
  bypass: (load: () => Promise<T>) => Promise<T>
}

export const createKunJsonCache = <T>({
  namespace,
  ttlSeconds,
  singleflight
}: KunJsonCacheSpec): KunJsonCache<T> => {
  const degraded = (op: string, key: string, error: unknown) =>
    kunLog('cache.degraded', { ns: namespace, op, key }, error)

  const read = async (key: string): Promise<KunCacheReadResult<T>> => {
    let cached: string | null
    try {
      cached = await getKv(key)
    } catch (error) {
      degraded('read', key, error)
      return { response: null, canWrite: false }
    }

    if (!cached) {
      return { response: null, canWrite: true }
    }

    try {
      return { response: JSON.parse(cached) as T, canWrite: true }
    } catch (error) {
      degraded('parse', key, error)
      try {
        await delKv(key)
      } catch (deleteError) {
        degraded('delete', key, deleteError)
      }
      return { response: null, canWrite: true }
    }
  }

  const write = async (key: string, response: T) => {
    try {
      await setKv(key, JSON.stringify(response), ttlSeconds)
    } catch (error) {
      degraded('write', key, error)
    }
  }

  const writeIfAbsent = async (key: string, response: T) => {
    try {
      await setKvIfAbsent(key, JSON.stringify(response), ttlSeconds)
    } catch (error) {
      degraded('write', key, error)
    }
  }

  const getOrLoad: KunJsonCache<T>['getOrLoad'] = async (keyInput, load) => {
    const startedAt = performance.now()
    let sourceMs: number | undefined
    const timedLoad = async () => {
      const loadStartedAt = performance.now()
      const response = await load()
      sourceMs = performance.now() - loadStartedAt
      return response
    }
    const done = (response: T, outcome: KunCacheOutcome) => {
      kunRecordCacheOutcome(
        namespace,
        outcome,
        performance.now() - startedAt,
        sourceMs
      )
      return response
    }

    const key = await keyInput
    if (key === null) {
      return done(await timedLoad(), 'degraded')
    }

    // 按真值判命中 (与迁移前各缓存一致): 外来写入的 0 / false / '' 当未命中, 回源后覆盖
    const cached = await read(key)
    if (cached.response) {
      return done(cached.response, 'hit')
    }
    // 读故障不进单飞: Redis 不可用时等锁只会空耗
    if (!cached.canWrite) {
      return done(await timedLoad(), 'degraded')
    }

    if (!singleflight) {
      const response = await timedLoad()
      await write(key, response)
      return done(response, 'miss')
    }

    const response = await kunCacheSingleflight({
      cacheKey: key,
      readCache: () => read(key),
      writeCache: (value) => write(key, value),
      writeCacheIfAbsent: (value) => writeIfAbsent(key, value),
      query: timedLoad
    })
    // 本请求没有回源: 结果来自别人写进缓存的那一份
    return done(response, sourceMs === undefined ? 'wait' : 'miss')
  }

  const bypass: KunJsonCache<T>['bypass'] = async (load) => {
    const startedAt = performance.now()
    const response = await load()
    const elapsed = performance.now() - startedAt
    kunRecordCacheOutcome(namespace, 'direct', elapsed, elapsed)
    return response
  }

  return { getOrLoad, bypass }
}
