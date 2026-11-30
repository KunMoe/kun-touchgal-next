import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as z from 'zod'

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'
import { DependencyFailure } from '~/lib/resilience/failure'
import {
  integrationFailureMessage,
  requestIntegrationJson
} from '~/server/integrations/core'

const fetchMock = vi.fn<typeof fetch>()

const schema = z.looseObject({ name: z.string(), count: z.number().nullish() })

const request = (
  notFound: { notFoundStatuses?: number[]; notFoundBody?: z.ZodType } = {}
) =>
  requestIntegrationJson({
    source: 'bangumi',
    ref: '42',
    url: 'https://upstream.test/subjects/42',
    schema,
    ...notFound
  })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })

const failureOf = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason
  )
  expect(error).toBeInstanceOf(DependencyFailure)
  return error as DependencyFailure
}

beforeEach(() => {
  vi.mocked(kunLog).mockClear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('requestIntegrationJson', () => {
  it('2xx 且形状相符: 返回校验后的应答, 不记日志, 出站带超时', async () => {
    fetchMock.mockResolvedValue(json({ name: 'a', count: 3, extra: true }))

    await expect(request()).resolves.toEqual({
      name: 'a',
      count: 3,
      extra: true
    })
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal)
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('登记过的状态码表示上游没有这个条目: 返回 null, 不记日志', async () => {
    const response = json({ title: 'Not Found' }, 404)
    fetchMock.mockResolvedValue(response)

    await expect(request({ notFoundStatuses: [404] })).resolves.toBeNull()
    expect(kunLog).not.toHaveBeenCalled()
    // 不读的应答体要释放, 否则连接一直占着
    expect(response.bodyUsed).toBe(true)
  })

  const productNotFound = z.looseObject({
    error: z.literal('PRODUCT_NOT_FOUND')
  })

  it('登记了应答体: 状态码与应答体都对得上才算「没有」', async () => {
    fetchMock.mockResolvedValue(json({ error: 'PRODUCT_NOT_FOUND' }, 404))

    await expect(
      request({ notFoundStatuses: [404], notFoundBody: productNotFound })
    ).resolves.toBeNull()
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 代理换了路由、网关的错误页也是 404: 当成「没有」就把故障报成了「未找到」
  it.each([
    ['别的错误码', json({ error: 'ROUTE_NOT_FOUND' }, 404)],
    ['不是 JSON', new Response('Cannot GET /api/x', { status: 404 })]
  ])(
    '登记了应答体: 404 的应答体对不上 (%s) 时按状态码报失败并记一行',
    async (_label, response) => {
      fetchMock.mockResolvedValue(response)

      const failure = await failureOf(
        request({ notFoundStatuses: [404], notFoundBody: productNotFound })
      )

      expect(failure).toMatchObject({ scope: 'misconfigured', status: 404 })
      expect(kunLog).toHaveBeenCalledExactlyOnceWith(
        'external.request_failed',
        { source: 'bangumi', id: '42', status: 404, scope: 'misconfigured' },
        failure
      )
      // 上游的应答体不进日志
      expect(failure.message).not.toContain('NOT_FOUND')
      expect(failure.message).not.toContain('Cannot GET')
    }
  )

  it.each([
    [401, 'misconfigured'],
    [403, 'misconfigured'],
    [429, 'rate_limited'],
    [500, 'transient'],
    [503, 'transient'],
    [400, 'request']
  ] as const)(
    '非 2xx (%i) 按状态码定范围 (%s), 只记一次日志',
    async (status, scope) => {
      fetchMock.mockResolvedValue(json({ title: 'x' }, status))

      const failure = await failureOf(request())

      expect(failure).toMatchObject({
        dependency: 'bangumi',
        scope,
        status
      })
      expect(kunLog).toHaveBeenCalledExactlyOnceWith(
        'external.request_failed',
        { source: 'bangumi', id: '42', status, scope },
        failure
      )
    }
  )

  it('默认不登记「没有」: 404 按凭据或地址问题报', async () => {
    fetchMock.mockResolvedValue(json({ title: 'Not Found' }, 404))

    const failure = await failureOf(request())

    expect(failure).toMatchObject({ scope: 'misconfigured', status: 404 })
    expect(kunLog).toHaveBeenCalledTimes(1)
  })

  it('连不上与超时是 transient (与审核 AI 同一套判据)', async () => {
    fetchMock.mockRejectedValueOnce(
      new TypeError('fetch failed', {
        cause: Object.assign(new Error('connect ECONNREFUSED'), {
          code: 'ECONNREFUSED'
        })
      })
    )
    fetchMock.mockRejectedValueOnce(
      new DOMException(
        'The operation was aborted due to timeout',
        'TimeoutError'
      )
    )

    await expect(failureOf(request())).resolves.toMatchObject({
      scope: 'transient',
      status: null
    })
    await expect(failureOf(request())).resolves.toMatchObject({
      scope: 'transient',
      status: null
    })
    expect(kunLog).toHaveBeenCalledTimes(2)
  })

  it('认不出的传输错误也是这次调用的失败 (request), 原错误留在 cause', async () => {
    const cause = new Error('unable to verify the first certificate')
    fetchMock.mockRejectedValue(cause)

    const failure = await failureOf(request())

    expect(failure).toMatchObject({ scope: 'request', cause })
    expect(failure.message).toContain('unable to verify the first certificate')
  })

  it('应答不是 JSON: request', async () => {
    fetchMock.mockResolvedValue(new Response('<html>502</html>'))

    await expect(failureOf(request())).resolves.toMatchObject({
      scope: 'request',
      status: null
    })
    expect(kunLog).toHaveBeenCalledTimes(1)
  })

  it('形状不符: request, 消息带上出错的字段', async () => {
    fetchMock.mockResolvedValue(json({ name: null }))

    const failure = await failureOf(request())

    expect(failure).toMatchObject({ scope: 'request', status: 200 })
    expect(failure.message).toMatch(/^Invalid bangumi response: .*name/s)
    expect(kunLog).toHaveBeenCalledTimes(1)
  })
})

describe('integrationFailureMessage', () => {
  const failure = (
    dependency: DependencyFailure['dependency'],
    scope: DependencyFailure['scope']
  ) => new DependencyFailure({ dependency, scope, message: 'x' })

  it('凭据不对与被限流各有文案, 其余沿用线上措辞', () => {
    expect(integrationFailureMessage(failure('bangumi', 'misconfigured'))).toBe(
      'Bangumi 暂不可用, 请联系站长'
    )
    expect(integrationFailureMessage(failure('steam', 'rate_limited'))).toBe(
      'Steam 请求过于频繁, 请稍后重试'
    )
    expect(integrationFailureMessage(failure('vndb', 'transient'))).toBe(
      'VNDB API 请求失败'
    )
    expect(integrationFailureMessage(failure('bangumi', 'request'))).toBe(
      'Bangumi API 请求失败'
    )
    expect(integrationFailureMessage(failure('dlsite', 'transient'))).toBe(
      'DLSite API 请求失败, 请稍后重试'
    )
  })

  it('不是外部来源的失败原样抛出 (代码缺陷交给 kunRoute)', () => {
    const bug = new TypeError(
      "Cannot read properties of undefined (reading 'x')"
    )
    expect(() => integrationFailureMessage(bug)).toThrow(bug)

    const s3 = failure('s3', 'transient')
    expect(() => integrationFailureMessage(s3)).toThrow(s3)
  })
})
