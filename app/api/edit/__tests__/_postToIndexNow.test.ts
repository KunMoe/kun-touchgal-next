import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { postToIndexNow } from '../_postToIndexNow'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('KUN_VISUAL_NOVEL_INDEX_NOW_KEY', 'test-indexnow-key')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('postToIndexNow', () => {
  it('请求体的 host 使用不含协议头的纯主机名, 与 keyLocation 和 urlList 主机一致', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }))
    const targetUrl = `${kunMoyuMoe.domain.main}/abcd1234`

    await postToIndexNow(targetUrl)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [endpoint, init] = fetchMock.mock.calls[0]
    expect(endpoint).toBe('https://www.bing.com/indexnow')
    expect(init?.method).toBe('POST')
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
      'User-Agent': kunMoyuMoe.titleShort
    })
    expect(init?.signal).toBeInstanceOf(AbortSignal)

    const body = JSON.parse(String(init?.body)) as {
      host: string
      key: string
      keyLocation: string
      urlList: string[]
    }
    const expectedHost = new URL(kunMoyuMoe.domain.main).host

    expect(body.host).toBe(expectedHost)
    expect(body.host).not.toContain('://')
    expect(body.key).toBe('test-indexnow-key')
    expect(body.keyLocation).toBe(
      `${kunMoyuMoe.domain.main}/test-indexnow-key.txt`
    )
    expect(new URL(body.keyLocation).host).toBe(body.host)
    expect(body.urlList).toEqual([targetUrl])
    expect(new URL(body.urlList[0]).host).toBe(body.host)
  })

  it('上游返回非 2xx 时抛出带状态码的错误', async () => {
    fetchMock.mockResolvedValue(
      new Response(null, {
        status: 422,
        statusText: 'Unprocessable Entity'
      })
    )

    await expect(
      postToIndexNow(`${kunMoyuMoe.domain.main}/abcd1234`)
    ).rejects.toThrow('IndexNow request failed with 422 Unprocessable Entity')
  })
})
