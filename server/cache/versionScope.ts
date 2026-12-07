import { randomUUID } from 'crypto'
import { getKv, getKvs, setKv, setKvIfAbsent } from '~/lib/redis'
import { kunLog } from '~/lib/log.server'

// 版本键: 共享缓存的键里带一段版本号, 失效 = 给版本键写一个新的随机值, 旧键随 TTL 自然过期。
// 版本键缺失时怎么办, 由它会不会被驱逐决定, 两侧 (读与写) 只从同一个策略值派生:
// - persistent: 不带 TTL, 缺失回落固定的 '0'。生产 Redis 是 volatile-lfu, 不带 TTL 的键不会被
//   驱逐, 所以「缺失」只发生在从没失效过的时候, 而那时 '0' 命名空间里不可能有失效前的条目
// - expiring: 带 TTL, 进入可驱逐集合。失效之后版本键随时可能被驱逐, 再回落固定值就会撞回
//   失效前仍存活的旧命名空间 (已失效的条目复活), 所以缺失时铸造一个随机新命名空间
//   (SET NX EX), NX 落败就重读采信胜者
// 只给版本键补 TTL 而不换掉回落, 正是上面那种复活; 这里没有「带 TTL + 固定回落」的写法。
// 把 persistent 翻成 expiring 是改一行策略, 存量键要另外分批补 TTL (T57 条件切片 C1)
export type KunPersistentVersionPolicy = { readonly kind: 'persistent' }
export type KunExpiringVersionPolicy = {
  readonly kind: 'expiring'
  readonly ttlSeconds: number
}
export type KunVersionPolicy =
  KunPersistentVersionPolicy | KunExpiringVersionPolicy

export interface KunVersionScope<
  P extends KunVersionPolicy = KunVersionPolicy
> {
  // 按实体分片的版本键共用一个 family (日志按它节流), 键是 family:分片号
  readonly family: string
  readonly key: string
  readonly policy: P
}

export const KUN_PERSISTENT_VERSION: KunPersistentVersionPolicy = Object.freeze(
  { kind: 'persistent' }
)

export const kunExpiringVersion = (
  ttlSeconds: number
): KunExpiringVersionPolicy => Object.freeze({ kind: 'expiring', ttlSeconds })

export const kunVersionScope = <P extends KunVersionPolicy>(
  family: string,
  policy: P,
  shard?: number
): KunVersionScope<P> => ({
  family,
  key: shard === undefined ? family : `${family}:${shard}`,
  policy
})

// 日志的 ns 取 family 而不取键: 键里带 uid / patchId, 拿它当节流键等于不节流
const logFieldsOf = (scopes: readonly KunVersionScope[]) => ({
  ns: [...new Set(scopes.map((scope) => scope.family))].join(','),
  key: scopes.map((scope) => scope.key).join(',')
})

const PERSISTENT_VERSION_FALLBACK = '0'

// 与数据键同一次 MGET 读出版本值的调用方 (收藏状态) 用它解读。只收 persistent:
// expiring 缺失时要铸造, 只能经 readKunVersions
export const persistentVersionOf = (
  _scope: KunVersionScope<KunPersistentVersionPolicy>,
  stored: string | null
) => stored ?? PERSISTENT_VERSION_FALLBACK

const resolveVersion = async (
  { key, policy }: KunVersionScope,
  stored: string | null
) => {
  if (policy.kind === 'persistent') {
    return stored ?? PERSISTENT_VERSION_FALLBACK
  }
  if (stored) {
    return stored
  }
  const fresh = randomUUID()
  const claimed = await setKvIfAbsent(key, fresh, policy.ttlSeconds)
  return claimed ? fresh : ((await getKv(key)) ?? fresh)
}

const readResolved = async (
  scopes: readonly KunVersionScope[],
  fetchStored: () => Promise<(string | null)[]>
): Promise<string[] | null> => {
  try {
    const stored = await fetchStored()
    return await Promise.all(
      scopes.map((scope, index) => resolveVersion(scope, stored[index] ?? null))
    )
  } catch (error) {
    kunLog('cache.degraded', { ...logFieldsOf(scopes), op: 'read' }, error)
    return null
  }
}

// 读 (或铸造) 故障返回 null: 这次不进共享缓存。单个作用域一条 GET
export const readKunVersion = async (scope: KunVersionScope) => {
  const versions = await readResolved([scope], async () => [
    await getKv(scope.key)
  ])
  return versions && versions[0]
}

// 一组作用域一次 MGET 读出 (组里只有一个也走 MGET), 任一故障整组返回 null
export const readKunVersions = (scopes: readonly KunVersionScope[]) =>
  readResolved(scopes, () => getKvs(scopes.map((scope) => scope.key)))

// 失效用的写入: 新的随机版本, expiring 带上 TTL。要与别的写进同一条脚本的调用方
// (登录时随令牌一起写会话版本键) 直接用它, 失败照常抛给那一方
export const kunVersionBumpKv = ({
  key,
  policy
}: KunVersionScope): {
  key: string
  value: string
  ttlSeconds?: number
} =>
  policy.kind === 'expiring'
    ? { key, value: randomUUID(), ttlSeconds: policy.ttlSeconds }
    : { key, value: randomUUID() }

// 永不抛: 失效没做成只记一条日志, 旧条目等 TTL 消失
export const bumpKunVersions = async (scopes: readonly KunVersionScope[]) => {
  await Promise.all(
    scopes.map(async (scope) => {
      const { key, value, ttlSeconds } = kunVersionBumpKv(scope)
      try {
        if (ttlSeconds === undefined) {
          await setKv(key, value)
        } else {
          await setKv(key, value, ttlSeconds)
        }
      } catch (error) {
        kunLog(
          'cache.invalidate_failed',
          { ...logFieldsOf([scope]), op: 'bump' },
          error
        )
      }
    })
  )
}
