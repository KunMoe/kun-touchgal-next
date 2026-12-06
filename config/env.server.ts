import { kunServerEnvSchemas } from '~/validations/env-schema'
import type * as z from 'zod'

// 服务端运行期配置的读取口 (T61)。分组、类型转换与回落都写在 validations/env-schema.ts,
// 这里只负责「按组解析当前进程的环境」:
// - kunServerEnv.<组>() 每次调用都现读现解析, 不缓存: 读取点的时机与直接读 process.env 时一样
//   (测试里 stubEnv 之后立刻生效, 不需要任何复位钩子), 一组只有几个键, 解析在微秒量级
// - 按组解析: lib/redis.ts 这类与 esno 脚本共用的模块只依赖本组的键, 不被无关的键拖垮
// - 解析失败抛 KunEnvError, 消息只有键名与原因, 不带取值
// 不 import 'server-only': instrumentation、cron 进程与 esno 脚本不在 react-server 层, 那个包的
// 默认入口一加载就抛错。.server.ts 后缀由 __tests__/client-bundle-boundary.test.ts 拦住客户端引用

type KunServerEnvGroup = keyof typeof kunServerEnvSchemas
type KunServerEnvOf<G extends KunServerEnvGroup> = z.output<
  (typeof kunServerEnvSchemas)[G]
>

interface KunEnvIssue {
  group: KunServerEnvGroup
  key: string
  message: string
}

export class KunEnvError extends Error {
  readonly issues: readonly KunEnvIssue[]

  constructor(issues: readonly KunEnvIssue[]) {
    super(
      `环境变量校验未通过: ${issues
        .map(({ group, key, message }) => `[${group}] ${key}: ${message}`)
        .join('; ')}`
    )
    this.name = 'KunEnvError'
    this.issues = issues
  }
}

const parseGroup = <G extends KunServerEnvGroup>(group: G) => {
  const result = kunServerEnvSchemas[group].safeParse(process.env)
  return result.success
    ? { ok: true as const, data: result.data as KunServerEnvOf<G> }
    : {
        ok: false as const,
        issues: result.error.issues.map((issue) => ({
          group,
          key: issue.path.join('.'),
          message: issue.message
        }))
      }
}

const readGroup = <G extends KunServerEnvGroup>(group: G) => {
  const result = parseGroup(group)
  if (!result.ok) {
    throw new KunEnvError(result.issues)
  }
  return result.data
}

// 只给读取点承担过「本该属于 schema 的语义」的组建访问器 (多处读取、回落、类型转换)。
// 其余分组照旧由各自的读取者直读 process.env (kun/inv-config-01 的存量基线), 见 env-schema.ts
export const kunServerEnv = {
  redis: () => readGroup('redis'),
  auth: () => readGroup('auth'),
  oidc: () => readGroup('oidc'),
  email: () => readGroup('email'),
  imageBed: () => readGroup('imageBed'),
  bangumi: () => readGroup('bangumi'),
  dbPool: () => readGroup('dbPool')
}

// 进程启动时的闸门 (instrumentation.ts 的 register() 最先调它): 解析全部分组, 有一组不过就把所有
// 问题一次报出来; 调用方记一条日志后以退出码 1 结束进程。所以这里的规则必须是构建期 envSchema 的
// 子集: 一条只在运行期生效的规则会让构建通过的发布起不来。返回值是可选功能的开关状态 (只有状态、
// 没有取值) 与这个进程的连接池上限: 不经部署链起来的进程 (pm2 resurrect 用了旧的 dump、检出被切回旧的
// ecosystem) 拿不到 KUN_DB_POOL_MAX、悄悄退回缺省的 10, 启动日志里要看得出来
export const assertServerEnv = () => {
  const issues = (
    Object.keys(kunServerEnvSchemas) as KunServerEnvGroup[]
  ).flatMap((group) => {
    const result = parseGroup(group)
    return result.ok ? [] : result.issues
  })
  if (issues.length > 0) {
    throw new KunEnvError(issues)
  }
  return {
    oidc: kunServerEnv.oidc().jwks ? 'on' : 'off',
    bangumi: kunServerEnv.bangumi().token ? 'token' : 'anonymous',
    dbPoolMax: kunServerEnv.dbPool().max
  } as const
}
