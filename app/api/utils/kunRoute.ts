import { NextResponse } from 'next/server'
import { verifyHeaderCookie } from '~/middleware/_verifyHeaderCookie'
import { viewerSessionOfRequest } from '~/server/viewer/fromRequest'
import {
  kunParseDeleteQuery,
  kunParseFormData,
  kunParseGetQuery,
  kunParsePostBody,
  kunParsePutBody
} from '~/app/api/utils/parseQuery'
import { can, KUN_CAPABILITY } from '~/constants/permission'
import { KUN_ROLE_LABEL } from '~/constants/role'
import { kunViolationCodeOf } from '~/server/db/violations'
import { kunAbuseGate } from '~/server/abuse/budget'
import { kunLog } from '~/lib/log.server'
import type * as z from 'zod'
import type { NextRequest } from 'next/server'
import type { KunCapability } from '~/constants/permission'
import type { KunViolationCode } from '~/server/db/violations'
import type { KunAbusePolicyName } from '~/server/abuse/policies'
import type { AdminAuditAction } from '~/server/audit/adminAudit'

// Route Handler 的入口构造器 (T10): 每个导出的 HTTP 方法在定义处声明访问级别, auth 必填,
// kun/inv-route-01 要求它是字面量, app/api/__tests__/routeManifest.test.ts 把全部声明列成清单。
// 解析、身份与能力门、序列化在这里各只有一份; 对象级授权 (作者或管理员、会话成员、发布资格)
// 仍在 service 里。这是高阶函数, 不是依赖注入
//
// 默认先解析后鉴权 (#52): 校验失败的请求不碰会话。只有 #60 裁定的表单用 order: 'auth-first'
// abuse 声明的频率预算 (server/abuse/policies.ts) 排在解析与鉴权之后、handler 之前: 校验失败、
// 没登录的请求不计数
//
// 测试兼容 (路由测试按模块 mock 依赖, 改这个文件时要守住):
// - next/server 只用 NextResponse.json: 多数测试把它 mock 成只有这一个导出
// - 解析函数只在用到的分支里引用: 测试 mock parseQuery 时只给本路由用的那一个, 访问工厂里
//   没有的导出会抛错, 所以不能在模块顶层建函数表
// - 除解析与鉴权 helper 外不读 req; 路由的第二个参数允许缺省
// - 会话结论只经 viewerSessionOfRequest 读已建好的上下文, 不为此新建: 只 mock 了
//   verifyHeaderCookie 的路由测试没有上下文, 未登录的分支照旧走到底

// public: 不读会话; optional: 读会话, 游客也放行; user: 必须登录, 可再要求一项能力
export type KunRouteAuth = 'public' | 'optional' | 'user'

export type KunRoutePayload = NonNullable<
  Awaited<ReturnType<typeof verifyHeaderCookie>>
>

type KunRouteActor<A extends KunRouteAuth> = A extends 'user'
  ? KunRoutePayload
  : A extends 'optional'
    ? KunRoutePayload | null
    : undefined

// 仓库里的动态段都是单段 ([id]、[uid]); 透传的 OIDC 通配段不声明 params
export type KunRouteParams = Record<string, string>

// 输入一定是对象: 请求体解析失败时 kunParse*Body 交给 schema 的是 null, 顶层可空的
// schema 会把坏请求当成合法输入放行 (parse-body-json-catch-null), 所以类型上就不收
type KunRouteSchema = z.ZodType<unknown, Record<string, unknown>>

type KunRouteInput<S> = S extends z.ZodType ? z.infer<S> : undefined

// string 照旧以 200 + 字符串返回 (业务错误); Response 原样透传 (写 cookie、410 桩、遗留的 401 等)
type KunRouteResult = string | object

// 迁移前就有的拒绝文案与状态码原样保留, 统一文案和状态码另行裁定。只减不增 (清单测试计数)
interface KunRouteLegacyDeny {
  unauthenticated?: string
  unauthenticatedStatus?: 401
  forbidden?: string
}

export interface KunRouteContext<A extends KunRouteAuth, I, P> {
  req: NextRequest
  input: I
  params: P
  actor: KunRouteActor<A>
}

interface KunRouteDefBase<
  A extends KunRouteAuth,
  I,
  P,
  R extends KunRouteResult = KunRouteResult
> {
  auth: A
  // 只给 user: 登录之后再要求的能力 (constants/permission.ts)
  capability?: A extends 'user' ? KunCapability : never
  // 动态段, 最先解析; 返回 string 即校验失败的消息
  params?: (raw: KunRouteParams) => P | string
  // 只给 user: 按账号 (及全站) 计的频率预算, 超限时回策略的文案。要按成本计费 (提及按人数)
  // 或只在部分分支计数 (moyu 只在缓存未命中时) 的, 在属主处调 reserveAbuseBudget
  abuse?: A extends 'user' ? readonly KunAbusePolicyName[] : never
  legacyDeny?: A extends 'user' ? KunRouteLegacyDeny : never
  // 只给 user: 这个入口成功的写入记在哪些管理审计动作名下 (server/audit/adminAudit.ts), 或写明
  // 不留痕的理由。kunRoute 不替 handler 写日志 (留什么只有 handler 知道), 这个字段是声明:
  // app/api/__tests__/routeManifest.test.ts 要求特权写入口必须写, 并核对声明的动作确实出现在
  // 本入口导入闭包里的 recordAdminAudit 调用上
  audit?: A extends 'user'
    ? readonly AdminAuditAction[] | { readonly exempt: string }
    : never
  handler: (ctx: KunRouteContext<A, I, P>) => Promise<R> | R
}

interface KunRouteInputDef<
  A extends KunRouteAuth,
  S,
  P,
  R extends KunRouteResult = KunRouteResult
> extends KunRouteDefBase<A, KunRouteInput<S>, P, R> {
  // get / delete 读 query, post / put 读 JSON 请求体; 不写 input 的入口在 handler 里自己解析
  input?: S
  order?: 'auth-first'
}

// 请求体的字节预算 (lib/http/readBody.ts, 取值在 constants/bodyBudget.ts), 只管 input 的解析。
// JSON 不写时取 KUN_BODY_BUDGET.json; multipart (form, 经 kunParseFormData) 没有默认值, 不写编译不过。
// 不写 input 的入口 kunRoute 不读请求体, 写了预算也不生效, 所以类型上不收: 它们在 handler 里
// 把预算传给自己调的解析函数
type KunRouteBodyBudget =
  { form?: undefined; maxBytes?: number } | { form: true; maxBytes: number }

type KunRouteBodyDef<
  A extends KunRouteAuth,
  S,
  P,
  R extends KunRouteResult
> = KunRouteInputDef<A, S, P, R> &
  ([S] extends [undefined]
    ? { form?: never; maxBytes?: never }
    : KunRouteBodyBudget)

// 出参契约 (T73): handler 回调返回 NextResponse<B> 时是 B, 返回裸 Response 时不可知, 其余照
// NextResponse.json 序列化的就是它自己。kunRoute 的拒绝与校验失败另以字符串回出
type KunRouteBodyOf<R> =
  R extends NextResponse<infer B> ? B : R extends Response ? unknown : R

// 第二个参数按 Next 的路由类型校验放宽为 unknown (通配段的 params 是 string[])。
// 返回类型带着出参, __kunInput 带着客户端该交的入参 (z.input, 没写 input 时是 unknown),
// __kunForm 说入参是 multipart 还是 JSON, 都只在类型上: types/api/contract.ts 从这三处推出
// kunFetch 的出入参与该用哪个函数发。不要写成 Promise<Response>, 那会把出参抹成不可知
// (types/api/__tests__/contract.test.ts 拦)
export type KunRouteHandler<
  In = unknown,
  Out = unknown,
  Form extends boolean = false
> = ((
  req: NextRequest,
  context?: { params?: Promise<unknown> }
) => Promise<NextResponse<Out | string>>) & {
  readonly __kunInput?: In
  readonly __kunForm?: Form
}

type KunRouteClientInput<S> = S extends z.ZodType ? z.input<S> : unknown

type KunRouteMethod =
  'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS'

type KunRouteAnyDef = KunRouteDefBase<KunRouteAuth, unknown, unknown> & {
  input?: KunRouteSchema
  order?: 'auth-first'
} & KunRouteBodyBudget

const KUN_UNAUTHENTICATED = '用户未登录'
const KUN_SESSION_UNAVAILABLE = '会话服务暂时不可用'

// 能力表只回答是否 (表里不放文案); 拒绝文案按这项能力的最低角色给出
const forbiddenMessage = (capability: KunCapability) =>
  `本页面仅${KUN_ROLE_LABEL[KUN_CAPABILITY[capability]]}可访问`

const parseInput = (
  method: KunRouteMethod,
  req: NextRequest,
  def: KunRouteAnyDef
): unknown => {
  const schema = def.input
  if (!schema) {
    return undefined
  }
  if (def.form) {
    return kunParseFormData(req, schema, { maxBytes: def.maxBytes })
  }
  switch (method) {
    case 'GET':
      return kunParseGetQuery(req, schema)
    case 'DELETE':
      return kunParseDeleteQuery(req, schema)
    case 'POST':
      return kunParsePostBody(req, schema, { maxBytes: def.maxBytes })
    case 'PUT':
      return kunParsePutBody(req, schema, { maxBytes: def.maxBytes })
    default:
      return undefined
  }
}

type KunRouteAuthResult =
  | { ok: true; actor: KunRoutePayload | null | undefined }
  | { ok: false; response: Response }

// 这个请求的会话结论是「不可用」(没拿到 Redis 或库的答复) 时的应答, 否则 null。没拿到答复不是
// 「未登录」: 回 503, 不回 200 的业务错误; 客户端的 kunFetch 把非 2xx 当作请求没有得到应答,
// 不当成处理器给出的否定。user 的入口由 authorize 调。optional 的入口不可用时照旧按游客放行;
// 其中拿游客的答案回答「访客本人的事实」的 (2FA 状态、OIDC 同意页的提交), 在 handler 里没有 actor
// 时先问这一句。public 的入口不解析会话, 没有结论可读, 在那里调恒为 null
export const kunSessionUnavailableResponse = async (
  req: NextRequest
): Promise<NextResponse<string> | null> => {
  const session = await viewerSessionOfRequest(req)
  if (session?.kind !== 'unavailable') {
    return null
  }
  kunLog('auth.session_unavailable', { source: 'route' }, session.cause)
  return NextResponse.json(KUN_SESSION_UNAVAILABLE, { status: 503 })
}

const authorize = async (
  req: NextRequest,
  def: KunRouteAnyDef
): Promise<KunRouteAuthResult> => {
  if (def.auth === 'public') {
    return { ok: true, actor: undefined }
  }

  const payload = await verifyHeaderCookie(req)
  if (def.auth === 'optional') {
    return { ok: true, actor: payload }
  }
  if (!payload) {
    const unavailable = await kunSessionUnavailableResponse(req)
    if (unavailable) {
      return { ok: false, response: unavailable }
    }
    const deny = def.legacyDeny
    return {
      ok: false,
      response: deny?.unauthenticatedStatus
        ? NextResponse.json(deny.unauthenticated ?? KUN_UNAUTHENTICATED, {
            status: deny.unauthenticatedStatus
          })
        : NextResponse.json(deny?.unauthenticated ?? KUN_UNAUTHENTICATED)
    }
  }
  if (def.capability && !can(payload, def.capability)) {
    return {
      ok: false,
      response: NextResponse.json(
        def.legacyDeny?.forbidden ?? forbiddenMessage(def.capability)
      )
    }
  }
  return { ok: true, actor: payload }
}

// 违例兜底: handler 里漏翻的三类 Prisma 已知违例 (外键、唯一、目标行不存在) 多半是并发删改,
// 原样冒出时 Next 回空体 500, kunFetch 抛错, 没写 finally 的提交按钮会一直转圈。这里只认这三个
// code (不读 meta, #57), 回一句通用文案并记 warn (route.violation); 精确到操作的文案仍由 service
// 负责 (事务里用 kunTx 的 violations 声明, 事务外自己 catch), 先于这里生效。其余异常
// (含 P2034、P2020 这类编程或并发信号) 这里不记, 原样重抛: 由 instrumentation.ts 的
// onRequestError 记为 request.unhandled (带调用栈), 这里再记一条只会多出一份堆栈
const KUN_VIOLATION_MESSAGE: Readonly<Record<KunViolationCode, string>> = {
  P2002: '数据已存在或已被修改, 请刷新页面后重试',
  P2003: '相关内容不存在或已被删除, 请刷新页面后重试',
  P2025: '相关内容不存在或已被删除, 请刷新页面后重试'
}

const pathOf = (req: NextRequest) => {
  try {
    return new URL(req.url).pathname
  } catch {
    return String(req.url)
  }
}

const runHandler = async (
  method: KunRouteMethod,
  req: NextRequest,
  def: KunRouteAnyDef,
  ctx: KunRouteContext<KunRouteAuth, unknown, unknown>
): Promise<KunRouteResult> => {
  try {
    return await def.handler(ctx as never)
  } catch (error) {
    const context = { method, path: pathOf(req), uid: ctx.actor?.uid }
    const code = kunViolationCodeOf(error)
    if (code) {
      kunLog('route.violation', { ...context, code })
      return KUN_VIOLATION_MESSAGE[code]
    }
    throw error
  }
}

const toResponse = (result: KunRouteResult) =>
  result instanceof Response ? result : NextResponse.json(result)

const defineRoute =
  (method: KunRouteMethod) =>
  (def: KunRouteAnyDef) =>
  async (
    req: NextRequest,
    context?: { params?: Promise<unknown> }
  ): Promise<Response> => {
    let params: unknown
    if (def.params) {
      const raw = (await context?.params) as KunRouteParams | undefined
      const parsed = def.params(raw ?? {})
      if (typeof parsed === 'string') {
        return NextResponse.json(parsed)
      }
      params = parsed
    }

    let input: unknown
    let actor: KunRoutePayload | null | undefined
    if (def.order === 'auth-first') {
      const auth = await authorize(req, def)
      if (!auth.ok) {
        return auth.response
      }
      actor = auth.actor
      input = await parseInput(method, req, def)
      if (typeof input === 'string') {
        return NextResponse.json(input)
      }
    } else {
      input = await parseInput(method, req, def)
      if (typeof input === 'string') {
        return NextResponse.json(input)
      }
      const auth = await authorize(req, def)
      if (!auth.ok) {
        return auth.response
      }
      actor = auth.actor
    }

    if (def.abuse?.length) {
      const denied = await kunAbuseGate(def.abuse, actor as KunRoutePayload)
      if (denied) {
        return NextResponse.json(denied)
      }
    }

    return toResponse(
      await runHandler(method, req, def, { req, input, params, actor } as never)
    )
  }

const queryRoute = defineRoute as (
  method: KunRouteMethod
) => <
  A extends KunRouteAuth,
  S extends KunRouteSchema | undefined = undefined,
  P = undefined,
  R extends KunRouteResult = KunRouteResult
>(
  def: KunRouteInputDef<A, S, P, R>
) => KunRouteHandler<KunRouteClientInput<S>, KunRouteBodyOf<R>>

const bodyRoute = defineRoute as (
  method: KunRouteMethod
) => <
  A extends KunRouteAuth,
  S extends KunRouteSchema | undefined = undefined,
  P = undefined,
  R extends KunRouteResult = KunRouteResult,
  F extends boolean = false
>(
  def: KunRouteBodyDef<A, S, P, R> & { form?: F }
) => KunRouteHandler<KunRouteClientInput<S>, KunRouteBodyOf<R>, F>

// PATCH / HEAD / OPTIONS 只有 OIDC 透传在用, 不解析输入
const bareRoute = defineRoute as (
  method: KunRouteMethod
) => <
  A extends KunRouteAuth,
  P = undefined,
  R extends KunRouteResult = KunRouteResult
>(
  def: KunRouteDefBase<A, undefined, P, R>
) => KunRouteHandler<unknown, KunRouteBodyOf<R>>

export const kunRoute = {
  get: queryRoute('GET'),
  delete: queryRoute('DELETE'),
  post: bodyRoute('POST'),
  put: bodyRoute('PUT'),
  patch: bareRoute('PATCH'),
  head: bareRoute('HEAD'),
  options: bareRoute('OPTIONS')
}
