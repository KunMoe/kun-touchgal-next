import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  KUN_OUTBOUND_DEFAULT_TIMEOUT_MS,
  kunOutboundFetch
} from '~/lib/http/kunOutboundFetch'

const fetchMock = vi.fn<typeof fetch>()

// 一直挂着、直到 signal 中止才以它的 reason 拒绝: 与 Node 的 fetch 在中止时的行为一致
const hangUntilAborted: typeof fetch = (_input, init) =>
  new Promise<Response>((_, reject) => {
    const signal = init?.signal
    signal?.addEventListener('abort', () => reject(signal.reason), {
      once: true
    })
  })

beforeEach(() => {
  fetchMock.mockReset()
  // 导入之后才替换全局 fetch: 封装必须在调用时才取它
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('kunOutboundFetch', () => {
  it('不给超时也带上默认超时的 signal', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    fetchMock.mockResolvedValue(new Response('ok'))

    await kunOutboundFetch('https://example.test/a')

    expect(timeoutSpy).toHaveBeenCalledExactlyOnceWith(
      KUN_OUTBOUND_DEFAULT_TIMEOUT_MS
    )
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal)
  })

  it('超时以 TimeoutError 原样拒绝, 不改写成别的错误', async () => {
    fetchMock.mockImplementation(hangUntilAborted)

    await expect(
      kunOutboundFetch('https://example.test/a', { timeoutMs: 20 })
    ).rejects.toMatchObject({ name: 'TimeoutError' })
  })

  it('调用方的 signal 与超时合并: 调用方先中止时以 AbortError 原样拒绝', async () => {
    fetchMock.mockImplementation(hangUntilAborted)
    const controller = new AbortController()

    const pending = kunOutboundFetch('https://example.test/a', {
      signal: controller.signal,
      timeoutMs: 60_000
    })
    controller.abort()

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    // 交给 fetch 的是合并后的 signal, 不是调用方那一个: 否则超时就丢了
    expect(fetchMock.mock.calls[0][1]?.signal).not.toBe(controller.signal)
  })

  it('调用方给了 signal 也照样超时', async () => {
    fetchMock.mockImplementation(hangUntilAborted)

    await expect(
      kunOutboundFetch('https://example.test/a', {
        signal: new AbortController().signal,
        timeoutMs: 20
      })
    ).rejects.toMatchObject({ name: 'TimeoutError' })
  })

  it('其余请求参数原样交给 fetch, timeoutMs 不往下传', async () => {
    fetchMock.mockResolvedValue(new Response('ok'))
    const url = new URL('https://example.test/b?q=1')

    await kunOutboundFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"a":1}',
      timeoutMs: 3000
    })

    const [input, init] = fetchMock.mock.calls[0]
    expect(input).toBe(url)
    expect(init).toEqual({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"a":1}',
      signal: expect.any(AbortSignal)
    })
  })

  it('非 2xx 原样返回, 不读 body', async () => {
    const response = new Response('{"code":"x"}', { status: 503 })
    fetchMock.mockResolvedValue(response)

    const res = await kunOutboundFetch('https://example.test/c')

    expect(res).toBe(response)
    expect(res.bodyUsed).toBe(false)
  })

  it('连接失败原样拒绝 (带 cause 的 TypeError 留给 lib/resilience/failure.ts 分类)', async () => {
    const error = new TypeError('fetch failed', {
      cause: Object.assign(new Error('connect ECONNREFUSED'), {
        code: 'ECONNREFUSED'
      })
    })
    fetchMock.mockRejectedValue(error)

    await expect(kunOutboundFetch('https://example.test/d')).rejects.toBe(error)
  })
})
