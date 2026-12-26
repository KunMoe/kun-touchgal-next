import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'
import { purgeCloudflareCache } from '~/server/cdn/purgeCloudflareCache'

const fetchMock = vi.fn()

const respond = (body: string, status = 200) =>
  fetchMock.mockResolvedValue(new Response(body, { status }))

beforeEach(() => {
  vi.mocked(kunLog).mockReset()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('KUN_CF_CACHE_ZONE_ID', 'zone')
  vi.stubEnv('KUN_CF_CACHE_PURGE_API_TOKEN', 'token')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('purgeCloudflareCache', () => {
  it('地址编码成浏览器请求它的样子再发出去', async () => {
    respond('{"success":true,"errors":[]}')

    await purgeCloudflareCache([
      'https://cdn.kun.test/patch/1/resource/ab/ユユカナ-全CG存档.7z',
      'https://cdn.kun.test/patch/1/banner/banner.avif'
    ])

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(
      'https://api.cloudflare.com/client/v4/zones/zone/purge_cache'
    )
    expect(JSON.parse(init.body)).toEqual({
      files: [
        'https://cdn.kun.test/patch/1/resource/ab/%E3%83%A6%E3%83%A6%E3%82%AB%E3%83%8A-%E5%85%A8CG%E5%AD%98%E6%A1%A3.7z',
        'https://cdn.kun.test/patch/1/banner/banner.avif'
      ]
    })
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('回 200 而 success 为 false 也算失败, 带上错误码', async () => {
    respond('{"success":false,"errors":[{"code":1012},{"code":1016}]}')

    await purgeCloudflareCache(['https://cdn.kun.test/a.7z'])

    expect(kunLog).toHaveBeenCalledExactlyOnceWith('cdn.purge_failed', {
      status: 200,
      files: 1,
      codes: '1012,1016'
    })
  })

  it('非 2xx、应答体不是 JSON 时照样只记日志、不抛错', async () => {
    respond('<html>', 502)

    await expect(
      purgeCloudflareCache(['https://cdn.kun.test/a.7z'])
    ).resolves.toEqual({ status: 502 })
    expect(kunLog).toHaveBeenCalledExactlyOnceWith('cdn.purge_failed', {
      status: 502,
      files: 1,
      codes: undefined
    })
  })
})
