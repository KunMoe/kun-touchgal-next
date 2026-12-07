import Redis from 'ioredis'
import type { RedisOptions } from 'ioredis'
import { randomUUID } from 'crypto'
import { kunServerEnv } from '~/config/env.server'
import { kunLog } from '~/lib/log.server'

const KUN_PATCH_REDIS_PREFIX = 'kun:touchgal'
const REDIS_MULTI_KEY_BATCH_SIZE = 500
const REDIS_CONNECT_TIMEOUT_MS = 2000
const REDIS_COMMAND_TIMEOUT_MS = 2000
const REDIS_RETRY_BASE_DELAY_MS = 100
const REDIS_RETRY_MAX_DELAY_MS = 2000
const SET_KVS_AND_ADD_SET_MEMBERS_EXTEND_TTL_SCRIPT = `
  local valueCount = tonumber(ARGV[1])
  local setTtl = tonumber(ARGV[2])
  local argIndex = 3

  for i = 1, valueCount do
    local value = ARGV[argIndex]
    local keyTtl = tonumber(ARGV[argIndex + 1])
    if keyTtl and keyTtl > 0 then
      redis.call("setex", KEYS[i], keyTtl, value)
    else
      redis.call("set", KEYS[i], value)
    end
    argIndex = argIndex + 2
  end

  local setKey = KEYS[valueCount + 1]
  local memberCount = tonumber(ARGV[argIndex])
  argIndex = argIndex + 1

  for i = 1, memberCount do
    redis.call("sadd", setKey, ARGV[argIndex])
    argIndex = argIndex + 1
  end

  local currentTtl = redis.call("ttl", setKey)
  if currentTtl < 0 or currentTtl < setTtl then
    redis.call("expire", setKey, setTtl)
  end

  return 1
`

const EXPIRE_KV_IF_TTL_LESS_THAN_SCRIPT = `
  local keyTtl = tonumber(ARGV[1])
  local currentTtl = redis.call("ttl", KEYS[1])
  if currentTtl < 0 or currentTtl < keyTtl then
    return redis.call("expire", KEYS[1], keyTtl)
  end

  return 0
`

// 模块加载时读一次: 端口转成数字、空密码归一为 undefined 都写在 schema 里 (validations/env-schema.ts)
const { host, port, password } = kunServerEnv.redis()

const redisOptions: RedisOptions = {
  port,
  host,
  password,
  lazyConnect: true,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
  connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
  commandTimeout: REDIS_COMMAND_TIMEOUT_MS,
  retryStrategy: (times) =>
    Math.min(times * REDIS_RETRY_BASE_DELAY_MS, REDIS_RETRY_MAX_DELAY_MS)
}

export const redis = new Redis(redisOptions)

// 连接状态只产出事件, 节流在登记表里 (每种状态每分钟一条); 状态机与「只在状态迁移时记一条」
// 留给 T41。挂了 error 监听之后, ioredis 也不再在每次连不上时自己打印一段没有时间的裸堆栈
redis.on('error', (error) => kunLog('dep.redis', { state: 'error' }, error))
redis.on('reconnecting', () => kunLog('dep.redis', { state: 'reconnecting' }))
redis.on('ready', () => kunLog('dep.redis_ready'))

let redisConnectPromise: Promise<void> | null = null

const connectRedis = async () => {
  if (redis.status === 'ready') {
    return
  }

  if (redisConnectPromise) {
    await redisConnectPromise
    return
  }

  if (redis.status !== 'wait' && redis.status !== 'end') {
    return
  }

  redisConnectPromise = redis.connect().finally(() => {
    redisConnectPromise = null
  })
  await redisConnectPromise
}

export const runRedisCommand = async <T>(command: () => Promise<T>) => {
  await connectRedis()
  return command()
}

export const evalKvScript = async <T>(
  script: string,
  keys: string[],
  args: Array<string | number>
) => {
  const keyStrings = keys.map((key) => `${KUN_PATCH_REDIS_PREFIX}:${key}`)
  const result = await runRedisCommand(() =>
    redis.eval(
      script,
      keyStrings.length,
      ...keyStrings,
      ...args.map((arg) => String(arg))
    )
  )
  return result as T
}

export const setKv = async (key: string, value: string, time?: number) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  if (time) {
    await runRedisCommand(() => redis.setex(keyString, time, value))
  } else {
    await runRedisCommand(() => redis.set(keyString, value))
  }
}

export const getKv = async (key: string) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  const value = await runRedisCommand(() => redis.get(keyString))
  return value
}

export const setKvIfAbsent = async (
  key: string,
  value: string,
  time: number
) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  const result = await runRedisCommand(() =>
    redis.set(keyString, value, 'EX', time, 'NX')
  )
  return result === 'OK'
}

export const getKvs = async (keys: string[]) => {
  if (keys.length === 0) {
    return []
  }

  const keyStrings = keys.map((key) => `${KUN_PATCH_REDIS_PREFIX}:${key}`)
  return runRedisCommand(() => redis.mget(...keyStrings))
}

export const delKv = async (key: string) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  await runRedisCommand(() => redis.del(keyString))
}

// 原子消费一次性 KV: 以 DEL 返回值判定, 并发携同一 key 只有一个调用方拿到 true
export const takeKv = async (key: string) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  const deleted = await runRedisCommand(() => redis.del(keyString))
  return deleted === 1
}

export const delKvs = async (keys: string[]) => {
  if (keys.length === 0) {
    return
  }

  const keyStrings = keys.map((key) => `${KUN_PATCH_REDIS_PREFIX}:${key}`)
  for (let i = 0; i < keyStrings.length; i += REDIS_MULTI_KEY_BATCH_SIZE) {
    await runRedisCommand(() =>
      redis.del(...keyStrings.slice(i, i + REDIS_MULTI_KEY_BATCH_SIZE))
    )
  }
}

interface KvValue {
  key: string
  value: string
  ttlSeconds?: number
}

interface KvSetMembers {
  key: string
  members: string[]
  setTtlSeconds?: number
}

export const setKvsAndAddKvSetMembers = async (
  values: KvValue[],
  set: KvSetMembers
) => {
  const { key: setKey, members, setTtlSeconds } = set
  const shouldExtendSetTtl =
    typeof setTtlSeconds === 'number' && setTtlSeconds > 0
  if (values.length === 0 && members.length === 0 && !shouldExtendSetTtl) {
    return
  }

  const setKeyString = `${KUN_PATCH_REDIS_PREFIX}:${setKey}`
  if (shouldExtendSetTtl) {
    const keys = [
      ...values.map(({ key }) => `${KUN_PATCH_REDIS_PREFIX}:${key}`),
      setKeyString
    ]
    const args = [values.length.toString(), setTtlSeconds.toString()]
    for (const { value, ttlSeconds } of values) {
      args.push(value, (ttlSeconds ?? 0).toString())
    }
    args.push(members.length.toString(), ...members)

    await runRedisCommand(() =>
      redis.eval(
        SET_KVS_AND_ADD_SET_MEMBERS_EXTEND_TTL_SCRIPT,
        keys.length,
        ...keys,
        ...args
      )
    )
    return
  }

  await runRedisCommand(async () => {
    const multi = redis.multi()
    for (const { key, value, ttlSeconds } of values) {
      const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
      if (ttlSeconds) {
        multi.setex(keyString, ttlSeconds, value)
      } else {
        multi.set(keyString, value)
      }
    }
    if (members.length > 0) {
      multi.sadd(setKeyString, ...members)
    }

    const results = await multi.exec()
    if (!results) {
      throw new Error('Redis transaction failed')
    }
    const failed = results.find(([error]) => error)
    if (failed?.[0]) {
      throw failed[0]
    }
  })
}

export const delKvsAndRemoveKvSetMembers = async (
  keys: string[],
  setKey: string,
  members: string[]
) => {
  if (keys.length === 0 && members.length === 0) {
    return
  }

  const setKeyString = `${KUN_PATCH_REDIS_PREFIX}:${setKey}`
  await runRedisCommand(async () => {
    const multi = redis.multi()
    const keyStrings = keys.map((key) => `${KUN_PATCH_REDIS_PREFIX}:${key}`)
    for (let i = 0; i < keyStrings.length; i += REDIS_MULTI_KEY_BATCH_SIZE) {
      multi.del(...keyStrings.slice(i, i + REDIS_MULTI_KEY_BATCH_SIZE))
    }
    if (members.length > 0) {
      multi.srem(setKeyString, ...members)
    }

    const results = await multi.exec()
    if (!results) {
      throw new Error('Redis transaction failed')
    }
    const failed = results.find(([error]) => error)
    if (failed?.[0]) {
      throw failed[0]
    }
  })
}

// 守卫键的值仍等于 expected 时, 才删这些键并从集合里摘掉这些成员 (一段 Lua, 原子)。
// 返回是否删了。供「这个会话的令牌还是我手里这张才删」一类的条件清理用
const DEL_KVS_AND_REMOVE_SET_MEMBERS_IF_KV_EQUALS_SCRIPT = `
  if redis.call("get", KEYS[1]) ~= ARGV[1] then
    return 0
  end
  for i = 3, #KEYS do
    redis.call("del", KEYS[i])
  end
  for i = 2, #ARGV do
    redis.call("srem", KEYS[2], ARGV[i])
  end
  return 1
`

export const delKvsAndRemoveKvSetMembersIfKvEquals = async (
  guardKey: string,
  expected: string,
  keys: string[],
  setKey: string,
  members: string[]
) => {
  const result = await evalKvScript<number>(
    DEL_KVS_AND_REMOVE_SET_MEMBERS_IF_KV_EQUALS_SCRIPT,
    [guardKey, setKey, ...keys],
    [expected, ...members]
  )
  return result === 1
}

// 只在键还在时覆盖它的值并设 TTL (SET … XX): 键已被删 (比如会话已被吊销) 就不写, 返回 false
export const replaceKvIfExists = async (
  key: string,
  value: string,
  time: number
) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  const result = await runRedisCommand(() =>
    redis.set(keyString, value, 'EX', time, 'XX')
  )
  return result === 'OK'
}

export const getKvSetMembers = async (key: string) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  return runRedisCommand(() => redis.smembers(keyString))
}

export const addKvSetMembers = async (key: string, members: string[]) => {
  if (members.length === 0) {
    return
  }

  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  await runRedisCommand(() => redis.sadd(keyString, ...members))
}

export const removeKvSetMembers = async (key: string, members: string[]) => {
  if (members.length === 0) {
    return
  }

  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  await runRedisCommand(() => redis.srem(keyString, ...members))
}

export const getKvHashAll = async (key: string) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  return runRedisCommand(() => redis.hgetall(keyString))
}

export const setKvHashFields = async (
  key: string,
  fields: Record<string, string>
) => {
  if (Object.keys(fields).length === 0) {
    return
  }

  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  await runRedisCommand(() => redis.hset(keyString, fields))
}

export const setKvAndExpireKvIfTtlLessThan = async (
  key: string,
  value: string,
  keyTime: number,
  ttlKey: string,
  ttlTime: number
) => {
  if (keyTime <= 0) {
    return
  }

  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  const ttlKeyString = `${KUN_PATCH_REDIS_PREFIX}:${ttlKey}`
  await runRedisCommand(async () => {
    const pipeline = redis.pipeline()
    pipeline.setex(keyString, keyTime, value)
    if (ttlTime > 0) {
      pipeline.eval(EXPIRE_KV_IF_TTL_LESS_THAN_SCRIPT, 1, ttlKeyString, ttlTime)
    }

    const results = await pipeline.exec()
    if (!results) {
      throw new Error('Redis pipeline failed')
    }
    const failed = results.find(([error]) => error)
    if (failed?.[0]) {
      throw failed[0]
    }
  })
}

export const acquireKvLock = async (key: string, ttlSeconds = 10) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  const token = randomUUID()
  const result = await runRedisCommand(() =>
    redis.set(keyString, token, 'EX', ttlSeconds, 'NX')
  )

  if (result !== 'OK') {
    return null
  }

  return token
}

export const releaseKvLock = async (key: string, token: string) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  await runRedisCommand(() =>
    redis.eval(
      `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("del", KEYS[1])
        end
        return 0
      `,
      1,
      keyString,
      token
    )
  )
}

// 仅当仍持有锁（token 匹配）时续期 TTL：供作业租约的心跳保活 (server/jobs/lease.ts)。
// token CAS 避免误续他人的锁（与 releaseKvLock 对称）。返回 false 即锁已不是自己的
// (键过期、被驱逐或已被别人持有)
export const renewKvLock = async (
  key: string,
  token: string,
  ttlSeconds: number
) => {
  const keyString = `${KUN_PATCH_REDIS_PREFIX}:${key}`
  const renewed = await runRedisCommand(() =>
    redis.eval(
      `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("expire", KEYS[1], ARGV[2])
        end
        return 0
      `,
      1,
      keyString,
      token,
      String(ttlSeconds)
    )
  )
  return renewed === 1
}
