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
