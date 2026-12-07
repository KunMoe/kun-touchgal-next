import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

// 开发机上录下的上游应答 (__fixtures__/<来源>/<名字>.json, 录制脚本在 docs/tmp/t56/fixtures-recorder/)。
// 匹配只看请求的方法、地址与 JSON 请求体, 不看请求头: 同一地址在不同请求头下的应答 (匿名的 404、
// 带无效令牌的 401) 各存一份, 录制时带的请求头记在 request.headers 里, 用哪一份由用例自己挑
export interface KunUpstreamFixture {
  request: {
    method: 'GET' | 'POST'
    url: string
    body?: unknown
    headers?: Record<string, string>
  }
  status: number
  body: unknown
}

const FIXTURE_ROOT = fileURLToPath(new URL('../__fixtures__', import.meta.url))

export const loadUpstreamFixture = (name: string): KunUpstreamFixture =>
  JSON.parse(
    readFileSync(join(FIXTURE_ROOT, `${name}.json`), 'utf8')
  ) as KunUpstreamFixture

const readRequest = async (input: RequestInfo | URL, init?: RequestInit) => {
  if (input instanceof Request) {
    const text = await input.clone().text()
    return { method: input.method, url: input.url, text }
  }
  return {
    method: (init?.method ?? 'GET').toUpperCase(),
    url: String(input),
    text: typeof init?.body === 'string' ? init.body : ''
  }
}

const parseBody = (text: string): unknown => {
  if (!text) {
    return undefined
  }
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

// 只认登记过的样本: 方法、地址逐字相同, 有请求体的再比 JSON 是否相等 (与键序无关)。
// 认不出的请求记进 unmatched 并以网络错误拒绝, 用例在 afterEach 里断言它为空,
// 免得「请求发错了地址」被路由的 catch 吞成一句失败文案、看起来像是在测失败路径
export const createFixtureFetch = (names: string[]) => {
  const fixtures = names.map(loadUpstreamFixture)
  const unmatched: string[] = []

  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = await readRequest(input, init)
    const body = parseBody(request.text)
    const fixture = fixtures.find(
      (candidate) =>
        candidate.request.method === request.method &&
        candidate.request.url === request.url &&
        (candidate.request.body === undefined ||
          isDeepStrictEqual(candidate.request.body, body))
    )
    if (!fixture) {
      unmatched.push(`${request.method} ${request.url} ${request.text}`)
      throw new TypeError('fetch failed: no upstream fixture for this request')
    }
    const isText = typeof fixture.body === 'string'
    return new Response(
      isText ? (fixture.body as string) : JSON.stringify(fixture.body),
      {
        status: fixture.status,
        headers: {
          'content-type': isText
            ? 'text/plain; charset=UTF-8'
            : 'application/json; charset=utf-8'
        }
      }
    )
  }

  return { fetchImpl, unmatched }
}
