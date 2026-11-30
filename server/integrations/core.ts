import * as z from 'zod'
import {
  EXTERNAL_SOURCE_META,
  isExternalSource
} from '~/constants/externalSource'
import { kunOutboundFetch } from '~/lib/http/kunOutboundFetch'
import { kunLog } from '~/lib/log.server'
import {
  DependencyFailure,
  classifyHttpStatus,
  toDependencyFailure
} from '~/lib/resilience/failure'
import type { ExternalSource } from '~/constants/externalSource'
import type { KunOutboundInit } from '~/lib/http/kunOutboundFetch'

// 外部元数据来源 (VNDB、Bangumi、Steam、DLsite) 的调用内核 (T56): 「这次调用为什么失败」只在这里
// 解释一次。原先每个调用点各解释一份: Bangumi 路由把 401 / 429 / 5xx 一律报成「未找到」且不留日志,
// 会社抓取的四个来源各自 catch 成空值, 「四个来源全挂」与「确实没有会社」分不出来。
//
// - 上游确实没有这个条目返回 null (哪些应答算「没有」由适配器登记); 其余失败一律抛带范围的 DependencyFailure
//   (lib/resilience/failure.ts 的词表): 状态码按 classifyHttpStatus, 超时与连不上按
//   toDependencyFailure, 应答不是 JSON 或形状不符归 request
// - 每种失败只在这里记一次 external.request_failed, 调用方不再记
// - 应答用调用方给的 zod schema 校验: 只声明实际读取的字段 (z.looseObject), 已知会漂移的字段
//   标为可空。上游改了形状就是一条带摘要的日志, 不会在页面上变成「未找到」或在会社抓取里静默变空

const SCHEMA_ERROR_MAX_LENGTH = 500

export interface IntegrationRequest<S extends z.ZodType> {
  source: ExternalSource
  // 日志里标明是哪个条目 (外部 ID); 不参与请求
  ref: string
  url: string
  init?: KunOutboundInit
  schema: S
  // 表示「上游没有这个条目」的状态码, 默认没有: 代理换了路由、地址写错也是 404, 一律当「没有」就是
  // 原先 Bangumi 把故障报成「未找到」的老问题。只登记确认过上游语义的 (Bangumi 带令牌时的 404)
  notFoundStatuses?: readonly number[]
  // 给了它, 状态码命中之后应答体还要对得上才算「没有」(DLsite 的 DLSITE_PRODUCT_NOT_FOUND);
  // 对不上按状态码报失败
  notFoundBody?: z.ZodType
}

const recordFailure = (ref: string, failure: DependencyFailure) => {
  kunLog(
    'external.request_failed',
    {
      source: failure.dependency,
      id: ref,
      status: failure.status,
      scope: failure.scope
    },
    failure
  )
  return failure
}

// 没拿到可用应答的失败: 超时与网络错误码由 toDependencyFailure 认 (与审核 AI 同一套判据)。
// 它认不出的 (TLS 证书错误、读到一半的 JSON 语法错误) 也是这次调用没拿到结果, 归 request
const transportFailure = (source: ExternalSource, error: unknown) => {
  const failure = toDependencyFailure(source, error)
  if (failure instanceof DependencyFailure) {
    return failure
  }
  return new DependencyFailure({
    dependency: source,
    scope: 'request',
    message:
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : `${source} request failed: ${String(error)}`,
    cause: error
  })
}

const isNotFoundResponse = async (res: Response, notFoundBody?: z.ZodType) => {
  if (!notFoundBody) {
    await res.body?.cancel()
    return true
  }
  // 读不出来 (不是 JSON、读到一半超时) 就是对不上, 按状态码报失败
  const body: unknown = await res.json().catch(() => undefined)
  return notFoundBody.safeParse(body).success
}

export const requestIntegrationJson = async <S extends z.ZodType>({
  source,
  ref,
  url,
  init,
  schema,
  notFoundStatuses = [],
  notFoundBody
}: IntegrationRequest<S>): Promise<z.output<S> | null> => {
  let res: Response
  try {
    res = await kunOutboundFetch(url, init)
  } catch (error) {
    throw recordFailure(ref, transportFailure(source, error))
  }

  if (
    notFoundStatuses.includes(res.status) &&
    (await isNotFoundResponse(res, notFoundBody))
  ) {
    return null
  }
  if (!res.ok) {
    // 上游的原始应答体不进日志, 只释放 (核对「没有」时已经读掉的不用再释放)
    if (!res.bodyUsed) {
      await res.body?.cancel()
    }
    throw recordFailure(
      ref,
      new DependencyFailure({
        dependency: source,
        scope: classifyHttpStatus(res.status),
        message: `${source} responded with status ${res.status}`,
        status: res.status
      })
    )
  }

  let body: unknown
  try {
    body = await res.json()
  } catch (error) {
    throw recordFailure(ref, transportFailure(source, error))
  }

  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    throw recordFailure(
      ref,
      new DependencyFailure({
        dependency: source,
        scope: 'request',
        message: `Invalid ${source} response: ${z
          .prettifyError(parsed.error)
          .slice(0, SCHEMA_ERROR_MAX_LENGTH)}`,
        status: res.status
      })
    )
  }
  return parsed.data
}

// 线上沿用的措辞; 凭据不对与被限流另有文案, 让站长与用户分得清
const FAILURE_MESSAGE: Record<ExternalSource, string> = {
  vndb: 'VNDB API 请求失败',
  bangumi: 'Bangumi API 请求失败',
  steam: 'Steam API 请求失败',
  dlsite: 'DLSite API 请求失败, 请稍后重试'
}

// 外部来源失败到中文文案的唯一映射 (线上仍是 T16 的字符串通道; 服务端错误码重开时只换这里)。
// 不是外部来源失败的错误原样抛出: 那是代码缺陷, 交给 kunRoute → onRequestError 记 request.unhandled
export const integrationFailureMessage = (error: unknown): string => {
  if (
    !(error instanceof DependencyFailure) ||
    !isExternalSource(error.dependency)
  ) {
    throw error
  }
  const { label } = EXTERNAL_SOURCE_META[error.dependency]
  if (error.scope === 'misconfigured') {
    return `${label} 暂不可用, 请联系站长`
  }
  if (error.scope === 'rate_limited') {
    return `${label} 请求过于频繁, 请稍后重试`
  }
  return FAILURE_MESSAGE[error.dependency]
}
