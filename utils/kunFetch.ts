import { kunSiteOrigin } from '~/config/env.public'
import type {
  KunApiBody,
  KunApiFormPath,
  KunApiJsonPath,
  KunApiOut,
  KunApiQuery
} from '~/types/api/contract'

type FetchOptions = {
  headers?: Record<string, string>
  query?: Record<string, string | number>
  body?: Record<string, unknown>
  formData?: FormData
}

// 失败只有一条通道: 断网、非 2xx、应答不是 JSON 都与业务失败 (200 + 字符串) 一样以字符串
// 返回, kunFetch 不抛异常, 调用方只写一条失败分支。
// 这里造出来的文案不能是合法 JSON: kunErrorHandler 先对字符串 JSON.parse, 抛异常才原样展示
export const KUN_FETCH_NETWORK_MESSAGE = '网络连接失败, 请检查网络后重试'
export const KUN_FETCH_PARSE_MESSAGE = '服务器返回了无法识别的内容, 请稍后重试'
// 非 2xx 一律以状态码结尾。响应体是 JSON 字符串时, 那是服务端给用户看的原因
// (CSRF 403、401、410), 放在前面
const kunFetchHttpMessage = (status: number, reason: string | null) => {
  const fallback = status >= 500 ? '服务暂时不可用, 请稍后重试' : '请求未能完成'
  return `${reason ?? fallback} (HTTP ${status})`
}
const KUN_FETCH_HTTP_MESSAGE = / \(HTTP \d{3}\)$/

// 请求没有得到 2xx 应答 (断网、非 2xx、应答不是 JSON), 也就是处理器没有给出结果。只给必须
// 分清这一点的站点用 (登出、2FA 临时令牌检查、输入过程中静默的自动搜索); 其余调用点把字符串
// 都当成同一种失败, 不要拿它分支。
// 返回 boolean 而不是类型谓词: 谓词的否定分支会把业务失败的字符串也排除掉, 让没收窄的值通过编译
export const isKunTransportFailure = (res: unknown): boolean =>
  typeof res === 'string' &&
  (res === KUN_FETCH_NETWORK_MESSAGE ||
    res === KUN_FETCH_PARSE_MESSAGE ||
    KUN_FETCH_HTTP_MESSAGE.test(res))

const reportKunFetchFailure = (detail: unknown) => {
  // eslint-disable-next-line no-console -- 客户端没有日志出口 (上报暂缓, T38 S5), 只留在浏览器控制台
  console.error(`Kun Fetch error: ${detail}`)
}

const readFailureReason = async (response: Response) => {
  try {
    const body: unknown = await response.json()
    return typeof body === 'string' && body.trim() ? body : null
  } catch {
    return null
  }
}

const kunFetchRequest = async <T>(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  options?: FetchOptions
): Promise<T | string> => {
  const { headers = {}, query, body, formData } = options || {}

  const queryString = query
    ? '?' +
      new URLSearchParams(
        Object.entries(query).map(([k, v]) => [k, String(v)])
      ).toString()
    : ''

  const fullUrl = `${kunSiteOrigin()}/api${url}${queryString}`

  const fetchOptions: RequestInit = {
    method,
    credentials: 'include',
    mode: 'cors',
    headers: {
      'X-Requested-With': 'kun-fetch',
      ...headers
    }
  }

  if (formData) {
    fetchOptions.body = formData
  } else if (body) {
    fetchOptions.body = JSON.stringify(body)
  }

  let response: Response
  try {
    response = await fetch(fullUrl, fetchOptions)
  } catch (error) {
    reportKunFetchFailure(error)
    return KUN_FETCH_NETWORK_MESSAGE
  }

  if (!response.ok) {
    reportKunFetchFailure(`Status: ${response.status}`)
    return kunFetchHttpMessage(
      response.status,
      await readFailureReason(response)
    )
  }

  try {
    return (await response.json()) as T | string
  } catch (error) {
    reportKunFetchFailure(error)
    return KUN_FETCH_PARSE_MESSAGE
  }
}

// 首参是 types/api/routes.gen.ts 里登记的路径时取第一个签名: 出入参从那个 route.ts 推出
// (types/api/contract.ts), 调用点不写类型实参。第二个签名只收不是字面量的地址
// (动态段拼出来的模板字符串、string 变量), 照旧自己写 <T>。字面量一律要走第一个签名: 入参对不上、
// 有必填项却没传、地址拼错、方法不对 (只有 POST 的路由用 kunFetchGet)、编码不对 (multipart 的
// 路由只收 kunFetchFormData, 反之亦然) 都报错, 不会静默落到第二个签名上、出参变成 unknown。
// 不只是对不上的时候: 有多个签名时 tsc 先按子类型关系挑一遍, 宽松的第二个签名要是收字面量,
// 会抢在第一个前面被选中 (查重的 Record<string, string> 查询就是这样)。
// 写了 <T> 时 U 取默认的 string, 字面量也能过, 由 lint 的 kun/inv-api-01 拦。
// 判别式: 字面量 (及其联合) 的 Record 有具名的键, {} 不满足它; string 与 `/a/${number}` 这类
// 模板类型的 Record 是索引签名, {} 满足
type KunDynamicPath<U extends string> = {} extends Record<U, 1> ? U : never

// 地址是几个字面量的联合 (cond ? '/a' : '/b') 时两个签名都不收: 按路由取的入参会是两条路由入参的
// 并集, 只对得上其中一条也能过。分成两次调用
type KunIsUnion<T, U = T> = T extends unknown
  ? [U] extends [T]
    ? false
    : true
  : never
type KunSinglePath<P> = true extends KunIsUnion<P> ? never : P

// 入参的键全是可选的 (或路由没写 input) 时可以不传, 有必填键时必须传
type KunQueryArgs<Q> = {} extends Q ? [query?: Q] : [query: Q]
type KunBodyArgs<B> = {} extends B ? [body?: B] : [body: B]

interface KunFetchQuery<M extends 'GET' | 'DELETE'> {
  <P extends KunApiJsonPath<M>>(
    url: KunSinglePath<P>,
    ...query: KunQueryArgs<KunApiQuery<M, P>>
  ): Promise<KunApiOut<M, P> | string>
  <T, U extends string = string>(
    url: KunDynamicPath<U>,
    query?: Record<string, string | number>
  ): Promise<T | string>
}

interface KunFetchBody<M extends 'POST' | 'PUT'> {
  <P extends KunApiJsonPath<M>>(
    url: KunSinglePath<P>,
    ...body: KunBodyArgs<KunApiBody<M, P>>
  ): Promise<KunApiOut<M, P> | string>
  <T, U extends string = string>(
    url: KunDynamicPath<U>,
    body?: Record<string, unknown>
  ): Promise<T | string>
}

interface KunFetchFormData {
  <P extends KunApiFormPath>(
    url: KunSinglePath<P>,
    formData: FormData
  ): Promise<KunApiOut<'POST', P> | string>
  <T, U extends string = string>(
    url: KunDynamicPath<U>,
    formData?: FormData
  ): Promise<T | string>
}

export const kunFetchGet = (async <T>(
  url: string,
  query?: Record<string, string | number>
): Promise<T | string> => {
  return kunFetchRequest<T>(url, 'GET', { query })
}) as KunFetchQuery<'GET'>

export const kunFetchPost = (async <T>(
  url: string,
  body?: Record<string, unknown>
): Promise<T | string> => {
  return kunFetchRequest<T>(url, 'POST', { body })
}) as KunFetchBody<'POST'>

export const kunFetchPut = (async <T>(
  url: string,
  body?: Record<string, unknown>
): Promise<T | string> => {
  return kunFetchRequest<T>(url, 'PUT', { body })
}) as KunFetchBody<'PUT'>

export const kunFetchDelete = (async <T>(
  url: string,
  query?: Record<string, string | number>
): Promise<T | string> => {
  return kunFetchRequest<T>(url, 'DELETE', { query })
}) as KunFetchQuery<'DELETE'>

export const kunFetchFormData = (async <T>(
  url: string,
  formData?: FormData
): Promise<T | string> => {
  // 漏传是调用方写错了, 不是运行时会遇到的失败
  if (!formData) {
    throw new Error('formData is required for kunFetchFormData')
  }
  return kunFetchRequest<T>(url, 'POST', { formData })
}) as KunFetchFormData
