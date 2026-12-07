// 服务端出站 HTTP 的唯一入口 (T56): 每一次出站都带超时, 漏写超时的写法在 lint 上过不去
// (kun/inv-outbound-01 只许本文件直接调 fetch)。逐个调用点各自声明超时的做法漏过两次:
// 按路由列清单补超时时漏掉了第二个 Bangumi 调用点, 收口发信时漏掉了第四份手写副本。
//
// 只管「有上界」这一件事, 其余原样交给调用方:
// - 失败不改写: 超时是 TimeoutError, 调用方自己的 signal 中止是 AbortError, 连不上是带 cause 的
//   TypeError。怎样分类只在 lib/resilience/failure.ts (classifyTransportError / toDependencyFailure),
//   审核的车道归因与外部元数据适配器都按它判断, 这里再包一层就成了第二个分类点
// - 不读 body (审核 AI 读的是 SSE 流)、不对非 2xx 抛错 (moyu 要读 problem JSON, 清 CDN 缓存只看
//   status)、不记日志 (失败由调用方按自己的事件记一次)
// - 每次调用时才取全局 fetch: 测试里的 vi.stubGlobal('fetch') 照常生效
// 超时取值由调用方按场景给 (IndexNow 3 秒、清 CDN 5 秒、发信 15 秒、审核 AI 见
// MODERATION_AI_TIMEOUT_MS), 不给则取默认值

export const KUN_OUTBOUND_DEFAULT_TIMEOUT_MS = 10 * 1000

export type KunOutboundInit = RequestInit & { timeoutMs?: number }

export const kunOutboundFetch = (
  input: string | URL,
  {
    timeoutMs = KUN_OUTBOUND_DEFAULT_TIMEOUT_MS,
    signal,
    ...init
  }: KunOutboundInit = {}
): Promise<Response> => {
  const timeout = AbortSignal.timeout(timeoutMs)
  // 调用方的中止 (如作业关停的宽限期满) 与超时取先到者
  return fetch(input, {
    ...init,
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout
  })
}
