import { getKv, setKv } from '~/lib/redis'
import {
  bumpKunVersions,
  KUN_PERSISTENT_VERSION,
  kunVersionBumpKv,
  kunVersionScope,
  readKunVersion
} from '~/server/cache/versionScope'
import type { UserState } from '~/types/api/session'

const USER_SESSION_CACHE_TTL_SECONDS = 10 * 60

// 两个版本都不带 TTL (volatile-lfu 下不会被驱逐)。按 uid 的版本键随用户数增长 (上界是用户总数),
// 要带 TTL 就把它改成 expiring, 并给存量键分批补 TTL (T57 条件切片 C1); 只补 TTL 不换策略,
// 被驱逐后回落 '0' 会让已失效的会话缓存在 TTL 内复活
const USER_SESSION_GENERATION = kunVersionScope(
  'session:user:generation',
  KUN_PERSISTENT_VERSION
)
const userSessionVersion = (uid: number) =>
  kunVersionScope('session:user:version', KUN_PERSISTENT_VERSION, uid)

interface UserSessionCacheScope {
  generation: string
  version: string
}

// 登录时与令牌写进同一条脚本 (establishKunSession), 失败随那次写入一起抛出
export const getUserSessionInvalidationKv = (uid: number) =>
  kunVersionBumpKv(userSessionVersion(uid))

// 快照的形状版本: UserState 换字段形状时加一。发布与回滚期间新旧构建共用一个 Redis, 键里带上
// 它, 两边就读不到对方写下的条目。不带的话, 回滚回去的旧构建会命中新形状的条目、把缺字段的
// 用户交给旧页面, 而且刷新仍是同一条, 要等它过期。代次与版本键仍然共用, 失效的语义不变
const USER_SESSION_SHAPE = 's3'

const getUserSessionCacheKey = (
  uid: number,
  { generation, version }: UserSessionCacheScope
) => `session:user:${USER_SESSION_SHAPE}:${generation}:${version}:${uid}`

// 读故障用异常表达 (调用方 .catch 后不读写缓存)。两个版本各一条 GET
export const getUserSessionCacheScope = async (
  uid: number
): Promise<UserSessionCacheScope> => {
  const [generation, version] = await Promise.all([
    readKunVersion(USER_SESSION_GENERATION),
    readKunVersion(userSessionVersion(uid))
  ])
  if (generation === null || version === null) {
    throw new Error('user session cache scope is unavailable')
  }

  return { generation, version }
}

const parseCachedUserSession = (value: string | null): UserState | null => {
  if (!value) {
    return null
  }

  try {
    const user = JSON.parse(value) as Partial<UserState>
    if (
      typeof user.uid !== 'number' ||
      typeof user.name !== 'string' ||
      !Array.isArray(user.blockedTagIds) ||
      // 换形状靠上面键里的形状版本隔开新旧条目; 这里再核一遍这个值对象, 不把缺字段的用户
      // 交给客户端 (与下面 parseCachedAuthUser 对 securityStamp 的处理相同)
      typeof user.dailyUploadMb?.used !== 'number' ||
      typeof user.dailyUploadMb.limit !== 'number'
    ) {
      return null
    }

    return user as UserState
  } catch {
    return null
  }
}

export const getCachedUserSession = async (
  uid: number,
  scope: UserSessionCacheScope
) => {
  const cached = await getKv(getUserSessionCacheKey(uid, scope))
  const user = parseCachedUserSession(cached)

  return user ? { user, scope } : null
}

export const setCachedUserSession = async (
  uid: number,
  user: UserState,
  scope: UserSessionCacheScope
) => {
  // key 已按 generation:version 命名空间化: 竞态下用旧 scope 写入只会落在读侧
  // 算不到的死键上并随 TTL 过期, 不产生脏读, 故无需重读 scope 做 CAS 守卫
  await setKv(
    getUserSessionCacheKey(uid, scope),
    JSON.stringify(user),
    USER_SESSION_CACHE_TTL_SECONDS
  )
}

// 鉴权热点路径 (verifyAndLoadUser) 专用的轻量用户缓存: 只存封禁判定与
// payload 覆盖需要的字段, 复用 UserState 会话缓存的 generation+version 失效,
// 与 resolveUserSessionByToken 路径共享同一套写路径 invalidate 接线
export interface AuthUserCache {
  id: number
  name: string
  role: number
  status: number
  blocked_tag_ids: number[]
  // 安全戳的毫秒值 (库里为 null 时是 0), 解析会话时与令牌的 cs 比较
  securityStamp: number
}

const getAuthUserCacheKey = (
  uid: number,
  { generation, version }: UserSessionCacheScope
) => `session:authuser:${generation}:${version}:${uid}`

const parseCachedAuthUser = (value: string | null): AuthUserCache | null => {
  if (!value) {
    return null
  }

  try {
    const user = JSON.parse(value) as Partial<AuthUserCache>
    if (
      typeof user.id !== 'number' ||
      typeof user.name !== 'string' ||
      typeof user.role !== 'number' ||
      typeof user.status !== 'number' ||
      !Array.isArray(user.blocked_tag_ids) ||
      // 上线之前写入的条目没有安全戳: 当作未命中回源, 不拿 undefined 去比
      typeof user.securityStamp !== 'number'
    ) {
      return null
    }

    return user as AuthUserCache
  } catch {
    return null
  }
}

export const getCachedAuthUser = async (
  uid: number,
  scope: UserSessionCacheScope
) => {
  const cached = await getKv(getAuthUserCacheKey(uid, scope))

  return parseCachedAuthUser(cached)
}

export const setCachedAuthUser = async (
  uid: number,
  user: AuthUserCache,
  scope: UserSessionCacheScope
) => {
  // 同 setCachedUserSession: 命名空间化的 key 已保证旧 scope 写入不可读, 免 CAS 重读
  await setKv(
    getAuthUserCacheKey(uid, scope),
    JSON.stringify(user),
    USER_SESSION_CACHE_TTL_SECONDS
  )
}

// 单次批量失效超过该阈值时改为整体翻代: 一次写入 O(1), 避免写入大量不带 TTL 的按 uid 版本键
export const BULK_SESSION_INVALIDATION_THRESHOLD = 50

export const invalidateUserSession = (uid: number) =>
  bumpKunVersions([userSessionVersion(uid)])

export const invalidateUserSessions = (uids: readonly number[]) => {
  const unique = [...new Set(uids)]
  if (!unique.length) {
    return Promise.resolve()
  }
  if (unique.length > BULK_SESSION_INVALIDATION_THRESHOLD) {
    return invalidateAllUserSessions()
  }
  return bumpKunVersions(unique.map(userSessionVersion))
}

export const invalidateAllUserSessions = () =>
  bumpKunVersions([USER_SESSION_GENERATION])
