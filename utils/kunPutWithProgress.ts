export interface KunPutFailure {
  // 没有得到应答 (断网、跨域不通、被中止) 时是 0, 同 XMLHttpRequest
  status: number
  body: string
}

interface KunPutOptions {
  signal: AbortSignal
  // 0 到 100 的整数
  onProgress: (percent: number) => void
}

interface KunPutRetryOptions extends KunPutOptions {
  // 这一次断了、还会再试: 在等待开始时调用, 下一次从头传
  onRetry: () => void
}

const RETRY_DELAYS_MS = [1000, 4000]

// 把文件直传到预签名地址。用 XMLHttpRequest 是因为 fetch 报不了上传进度。只给对象存储用:
// 不带 cookie 与 x-requested-with, 站内接口走 kunFetch。
// 与 kunFetch 一样不抛异常: 传完返回 null, 失败 (含被中止) 返回 KunPutFailure
export const kunPutWithProgress = (
  url: string,
  file: Blob,
  { signal, onProgress }: KunPutOptions
) =>
  new Promise<KunPutFailure | null>((resolve) => {
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()

    xhr.upload.onprogress = (event) => {
      onProgress(Math.round((event.loaded * 100) / file.size))
    }
    // 得到应答、断网、被中止都以 loadend 收尾
    xhr.onloadend = () => {
      signal.removeEventListener('abort', abort)
      const isOk = xhr.status >= 200 && xhr.status < 300
      resolve(isOk ? null : { status: xhr.status, body: xhr.responseText })
    }

    xhr.open('PUT', url)
    // 预签名把这个类型签了进去 (lib/s3.ts 的 presignPutObject), 不一致存储会拒收
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    signal.addEventListener('abort', abort)
    xhr.send(file)
    // 传进来时就已经中止的 signal 不会再派发 abort 事件
    if (signal.aborted) {
      abort()
    }
  })

// 失败之后隔多久再试一次, null 是不再试。retried 是已经重试过的次数。
// 只重试等一等可能就好的: 没有应答 (0)、408、429 与 5xx; 其余 4xx (签名过期、大小或类型
// 不符) 再传一遍结果一样。被中止的 status 也是 0, 由调用方先看 signal
export const kunPutRetryDelay = (status: number, retried: number) => {
  const isTemporary =
    status === 0 || status === 408 || status === 429 || status >= 500
  return isTemporary ? (RETRY_DELAYS_MS[retried] ?? null) : null
}

// 等满 ms, 或者 signal 中止就提前结束
const waitUnlessAborted = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    signal.addEventListener('abort', finish)
  })

// 带重试的直传: 预签名地址在有效期内可以重复使用, 每次都往同一个地址重传整个文件。
// 返回值同 kunPutWithProgress, 失败时是最后一次的原因
export const kunPutWithRetry = async (
  url: string,
  file: Blob,
  { onRetry, ...options }: KunPutRetryOptions
) => {
  const { signal } = options
  for (let retried = 0; ; retried++) {
    const failure = await kunPutWithProgress(url, file, options)
    if (!failure || signal.aborted) {
      return failure
    }
    const delay = kunPutRetryDelay(failure.status, retried)
    if (delay === null) {
      return failure
    }
    onRetry()
    await waitUnlessAborted(delay, signal)
    if (signal.aborted) {
      return failure
    }
  }
}
