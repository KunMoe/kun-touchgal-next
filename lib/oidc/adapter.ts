import { errors } from 'oidc-provider'
import { prisma } from '~/prisma/index'
import { kunList } from '~/server/db/lists'
import {
  delKv,
  delKvs,
  evalKvScript,
  getKv,
  getKvSetMembers,
  setKvIfAbsent,
  setKvsAndAddKvSetMembers
} from '~/lib/redis'
import { decryptClientSecret } from './secret'
import type { Adapter, AdapterFactory, AdapterPayload } from 'oidc-provider'

// 带 grantId 的可撤销对象，需登记到 grant 索引集合供 revokeByGrantId 使用。
const GRANTABLE = new Set([
  'AccessToken',
  'AuthorizationCode',
  'RefreshToken',
  'DeviceCode',
  'BackchannelAuthenticationRequest'
])

const nowSeconds = () => Math.floor(Date.now() / 1000)

const mainKey = (name: string, id: string) => `oidc:${name}:${id}`
const grantKey = (grantId: string) => `oidc:grant:${grantId}`
const userCodeKey = (userCode: string) => `oidc:userCode:${userCode}`
const uidKey = (uid: string) => `oidc:uid:${uid}`

// consume 的比较交换: 键的值还是读到的那一份才写回, SET … KEEPTTL 留着键自己剩下的寿命。
// 键已不在 (过期、destroy、按 grant 吊销) 或已被改写时不写、返回 0: 不会把刚删掉的键写回来
const CONSUME_IF_UNCHANGED_SCRIPT = `
  if redis.call("get", KEYS[1]) ~= ARGV[1] then
    return 0
  end
  redis.call("set", KEYS[1], ARGV[2], "KEEPTTL")
  return 1
`

// consume 没能由自己把条目标成已消费时抛出 (上游契约: 返回 false 不够, provider 不看返回值)。
// 与上游顺序路径上同一情形的错误同类, 输掉并发的请求收到协议里的 400 而不是 500 的 server_error:
// PAR 在授权端点被消费 (actions/authorization/respond.js), 其余在令牌端点 (helpers/grant_source.js、
// actions/grants/refresh_token.js)
const consumeRejection = (name: string) =>
  name === 'PushedAuthorizationRequest'
    ? new errors.InvalidRequestUri(
        'request_uri is invalid, expired, or was already used'
      )
    : new errors.InvalidGrant(`${name} already consumed or removed`)

// Client（依赖方应用）是长期配置，从 Prisma oidc_client 表读取并映射为 provider 元数据。
// upsert/destroy 空实现——client 生命周期由 admin API 管理。
const createClientAdapter = (): Adapter => ({
  async find(id) {
    const row = await prisma.orm.public.oidc_client
      .where({ client_id: id })
      .select(
        'client_id',
        'client_name',
        'client_secret',
        'redirect_uris',
        'post_logout_redirect_uris',
        'grant_types',
        'response_types',
        'scopes',
        'token_endpoint_auth_method',
        'is_first_party',
        'disabled'
      )
      .first()
    if (!row || row.disabled) {
      return undefined
    }
    const metadata: AdapterPayload = {
      client_id: row.client_id,
      client_name: row.client_name,
      redirect_uris: kunList(row.redirect_uris),
      post_logout_redirect_uris: kunList(row.post_logout_redirect_uris),
      grant_types: kunList(row.grant_types),
      response_types: kunList(
        row.response_types
      ) as AdapterPayload['response_types'],
      scope: kunList(row.scopes).join(' '),
      token_endpoint_auth_method:
        row.token_endpoint_auth_method as AdapterPayload['token_endpoint_auth_method'],
      // 自定义元数据：经 extraClientMetadata 透传，供 loadExistingGrant 判定可信一方。
      is_first_party: row.is_first_party
    }
    if (row.token_endpoint_auth_method !== 'none') {
      metadata.client_secret = decryptClientSecret(row.client_secret)
    }
    return metadata
  },
  async upsert() {},
  async destroy() {},
  async findByUserCode() {
    return undefined
  },
  async findByUid() {
    return undefined
  },
  async consume() {},
  async revokeByGrantId() {}
})

// 其余 OIDC 运行时对象走 Redis，靠 TTL 自动过期。key 前缀 kun:touchgal: 由 lib/redis.ts 补全。
const createRedisModelAdapter = (name: string): Adapter => ({
  async upsert(id, payload, expiresIn) {
    const key = mainKey(name, id)
    // ReplayDetection 登记「这个 jti 用过了」: 上游先 find、没找到才 save, 并发的两次重放都找不到、
    // 都登记得上。这里只在键不存在时写 (SET NX), 已有未过期的登记就拒绝, 并发里只过得去一个。
    // 调用方有 DPoP 证明与 JWT 客户端认证, 这里分不出是哪个端点, 取各端点都合法的 invalid_request。
    // 上游登记时总带着寿命 (models/replay_detection.js 的 save(exp - now))
    if (name === 'ReplayDetection') {
      const ttl = expiresIn as number
      if (!(await setKvIfAbsent(key, JSON.stringify(payload), ttl))) {
        throw new errors.InvalidRequest('replay detected')
      }
      return
    }
    const values = [
      { key, value: JSON.stringify(payload), ttlSeconds: expiresIn }
    ]

    if (payload.userCode) {
      values.push({
        key: userCodeKey(payload.userCode),
        value: id,
        ttlSeconds: expiresIn
      })
    }
    if (payload.uid) {
      values.push({
        key: uidKey(payload.uid),
        value: id,
        ttlSeconds: expiresIn
      })
    }

    const hasGrant = GRANTABLE.has(name) && Boolean(payload.grantId)
    await setKvsAndAddKvSetMembers(values, {
      key: hasGrant ? grantKey(payload.grantId as string) : 'oidc:noop',
      members: hasGrant ? [`${name}:${id}`] : [],
      setTtlSeconds: hasGrant ? expiresIn : undefined
    })
  },

  async find(id) {
    const raw = await getKv(mainKey(name, id))
    return raw ? (JSON.parse(raw) as AdapterPayload) : undefined
  },

  async findByUserCode(userCode) {
    const id = await getKv(userCodeKey(userCode))
    if (!id) {
      return undefined
    }
    const raw = await getKv(mainKey(name, id))
    return raw ? (JSON.parse(raw) as AdapterPayload) : undefined
  },

  async findByUid(uid) {
    const id = await getKv(uidKey(uid))
    if (!id) {
      return undefined
    }
    const raw = await getKv(mainKey(name, id))
    return raw ? (JSON.parse(raw) as AdapterPayload) : undefined
  },

  // 只有把条目从「未消费」标成「已消费」的那一次调用成功, 其余一律拒绝。provider 先 find、看过
  // consumed 才来 consume, 并发的两个请求都会走到这里; 一次性对象 (授权码、refresh token、PAR)
  // 签发之后除了 consume 没有别的写入, 值变了就是别人先消费了。键不在 (过期、destroy、按 grant
  // 吊销) 也拒绝: 顺序路径上这就是 not found, 放过去会在已吊销的 grant 上接着签发令牌。
  // PAR 不挂 grant, 键不在只会是刚过期 (寿命 60 秒): 上游对早已过期的 PAR 不调 consume、照常
  // 放行, 这里拒掉的只是「find 之后、consume 之前」到期的那一瞬。
  // Redis 出错原样抛出 (失败即拒绝)
  async consume(id) {
    const key = mainKey(name, id)
    const raw = await getKv(key)
    if (!raw) {
      throw consumeRejection(name)
    }
    const payload = JSON.parse(raw) as AdapterPayload
    if (payload.consumed) {
      throw consumeRejection(name)
    }
    payload.consumed = nowSeconds()
    const swapped = await evalKvScript<number>(
      CONSUME_IF_UNCHANGED_SCRIPT,
      [key],
      [raw, JSON.stringify(payload)]
    )
    if (swapped !== 1) {
      throw consumeRejection(name)
    }
  },

  async destroy(id) {
    await delKv(mainKey(name, id))
  },

  async revokeByGrantId(grantId) {
    const members = await getKvSetMembers(grantKey(grantId))
    if (members.length) {
      await delKvs(members.map((member) => `oidc:${member}`))
    }
    await delKv(grantKey(grantId))
  }
})

export const createOidcAdapter: AdapterFactory = (name): Adapter =>
  name === 'Client' ? createClientAdapter() : createRedisModelAdapter(name)
