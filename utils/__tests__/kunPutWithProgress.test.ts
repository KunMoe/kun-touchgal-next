import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  kunPutRetryDelay,
  kunPutWithProgress,
  kunPutWithRetry
} from '../kunPutWithProgress'

// 只实现用到的那部分 XMLHttpRequest: 中止与断网时 status 为 0、照样派发 loadend, 没发送之前
// abort() 什么事件都不派发 (规范如此)
class FakeXhr {
  static last: FakeXhr
  static count = 0

  upload: { onprogress?: (event: { loaded: number }) => void } = {}
  onloadend?: () => void
  status = 0
  responseText = ''
  headers: Record<string, string> = {}
  request: { method: string; url: string; body?: unknown } | null = null
  isSent = false

  constructor() {
    FakeXhr.last = this
    FakeXhr.count++
  }
  open(method: string, url: string) {
    this.request = { method, url }
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
  send(body: unknown) {
    this.request!.body = body
    this.isSent = true
  }
  abort() {
    if (this.isSent) {
      this.settle(0, '')
    }
  }
  settle(status: number, body: string) {
    this.status = status
    this.responseText = body
    this.onloadend?.()
  }
}

const URL = 'https://s3.test/patch/tmp/1/a.zip?X-Amz-Signature=x'
const file = new Blob(['x'.repeat(2000)])

const put = (signal = new AbortController().signal) => {
  const onProgress = vi.fn()
  const result = kunPutWithProgress(URL, file, { signal, onProgress })
  return { xhr: FakeXhr.last, result, onProgress }
}

beforeEach(() => {
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
  FakeXhr.count = 0
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('kunPutWithProgress', () => {
  it('PUT 原文件, 只带预签名里签过的 Content-Type', async () => {
    const { xhr, result } = put()
    xhr.settle(200, '')

    await expect(result).resolves.toBeNull()
    expect(xhr.request).toEqual({ method: 'PUT', url: URL, body: file })
    expect(xhr.headers).toEqual({ 'Content-Type': 'application/octet-stream' })
  })

  it('进度按文件大小折成整数百分比', () => {
    const { xhr, onProgress } = put()
    xhr.upload.onprogress?.({ loaded: 667 })
    xhr.upload.onprogress?.({ loaded: 2000 })

    expect(onProgress.mock.calls).toEqual([[33], [100]])
  })

  it('非 2xx 交回状态码与存储给的原因', async () => {
    const { xhr, result } = put()
    xhr.settle(403, '<Code>SignatureDoesNotMatch</Code>')

    await expect(result).resolves.toEqual({
      status: 403,
      body: '<Code>SignatureDoesNotMatch</Code>'
    })
  })

  it('断网时 status 是 0', async () => {
    const { xhr, result } = put()
    xhr.settle(0, '')

    await expect(result).resolves.toEqual({ status: 0, body: '' })
  })

  it('signal 中止时停下请求并收尾', async () => {
    const controller = new AbortController()
    const { result } = put(controller.signal)
    controller.abort()

    await expect(result).resolves.toEqual({ status: 0, body: '' })
  })

  it('传进来时已经中止的 signal 也会收尾, 不会一直等', async () => {
    const { result } = put(AbortSignal.abort())

    await expect(result).resolves.toEqual({ status: 0, body: '' })
  })
})

describe('kunPutRetryDelay', () => {
  it.each([0, 408, 429, 500, 503])('%i 隔 1 秒、4 秒各再试一次', (status) => {
    expect([0, 1, 2].map((n) => kunPutRetryDelay(status, n))).toEqual([
      1000,
      4000,
      null
    ])
  })

  it.each([400, 403, 404, 413])('%i 不再试', (status) => {
    expect(kunPutRetryDelay(status, 0)).toBeNull()
  })
})

describe('kunPutWithRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const putWithRetry = () => {
    const controller = new AbortController()
    const onRetry = vi.fn()
    const result = kunPutWithRetry(URL, file, {
      signal: controller.signal,
      onProgress: vi.fn(),
      onRetry
    })
    return { controller, onRetry, result }
  }

  it('先回 503 再回 200: 往同一个地址重传整个文件, 最终成功', async () => {
    const { onRetry, result } = putWithRetry()
    FakeXhr.last.settle(503, '')
    await vi.advanceTimersByTimeAsync(999)
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(FakeXhr.count).toBe(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(FakeXhr.count).toBe(2)
    expect(FakeXhr.last.request).toEqual({
      method: 'PUT',
      url: URL,
      body: file
    })
    FakeXhr.last.settle(200, '')

    await expect(result).resolves.toBeNull()
  })

  it('一共只传三次, 交回最后一次的原因', async () => {
    const { onRetry, result } = putWithRetry()
    FakeXhr.last.settle(0, '')
    await vi.advanceTimersByTimeAsync(1000)
    FakeXhr.last.settle(0, '')
    await vi.advanceTimersByTimeAsync(4000)
    FakeXhr.last.settle(503, 'SlowDown')

    await expect(result).resolves.toEqual({ status: 503, body: 'SlowDown' })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(FakeXhr.count).toBe(3)
    expect(onRetry).toHaveBeenCalledTimes(2)
  })

  it('4xx 立即停', async () => {
    const { onRetry, result } = putWithRetry()
    FakeXhr.last.settle(403, 'expired')

    await expect(result).resolves.toEqual({ status: 403, body: 'expired' })
    expect(vi.getTimerCount()).toBe(0)
    expect(onRetry).not.toHaveBeenCalled()
  })

  it('上传途中取消, 不当成断网重试', async () => {
    const { controller, onRetry, result } = putWithRetry()
    controller.abort()

    await expect(result).resolves.toEqual({ status: 0, body: '' })
    expect(vi.getTimerCount()).toBe(0)
    expect(onRetry).not.toHaveBeenCalled()
  })

  it('等着重试时取消, 立即收尾且不再发请求', async () => {
    const { controller, result } = putWithRetry()
    FakeXhr.last.settle(503, '')
    await vi.advanceTimersByTimeAsync(500)
    controller.abort()

    await expect(result).resolves.toEqual({ status: 503, body: '' })
    expect(vi.getTimerCount()).toBe(0)
    expect(FakeXhr.count).toBe(1)
  })
})
