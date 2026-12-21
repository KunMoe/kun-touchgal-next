import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { kunPutWithProgress } from '../kunPutWithProgress'

// 只实现用到的那部分 XMLHttpRequest: 中止与断网时 status 为 0、照样派发 loadend, 没发送之前
// abort() 什么事件都不派发 (规范如此)
class FakeXhr {
  static last: FakeXhr

  upload: { onprogress?: (event: { loaded: number }) => void } = {}
  onloadend?: () => void
  status = 0
  responseText = ''
  headers: Record<string, string> = {}
  request: { method: string; url: string; body?: unknown } | null = null
  isSent = false

  constructor() {
    FakeXhr.last = this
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
