import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { getDlsiteSnapshot } from '~/server/integrations/dlsite'

const fetchMock = vi.fn<typeof fetch>()

const respond = (body: unknown, status = 200) => {
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetchMock)
}

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

describe('getDlsiteSnapshot', () => {
  it('编号去空白转大写再查; 标签串按半角与全角逗号拆开、去重', async () => {
    respond({
      data: {
        title_default: ' 默认标题 ',
        title_jp: '日文标题',
        tags: '純愛, 学園，純愛',
        circle_name: ' 社团 ',
        circle_link: ' https://example.com '
      }
    })

    await expect(getDlsiteSnapshot(' rj01 ')).resolves.toEqual({
      titleDefault: '默认标题',
      titleJp: '日文标题',
      titleEn: '',
      released: '',
      tags: ['純愛', '学園'],
      developers: [{ name: '社团', website: 'https://example.com' }]
    })
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://dlapi.arnebiae.com/api/dlsite?code=RJ01'
    )
  })

  it('没有社团名就没有会社, 没有社团链接就不带官网', async () => {
    respond({ data: { title_default: 'T', circle_name: '  ' } })
    await expect(getDlsiteSnapshot('RJ1')).resolves.toMatchObject({
      developers: []
    })

    respond({ data: { title_default: 'T', circle_name: 'C' } })
    await expect(getDlsiteSnapshot('RJ1')).resolves.toMatchObject({
      developers: [{ name: 'C' }]
    })
  })

  it('404 只有带 DLSITE_PRODUCT_NOT_FOUND 才是没有这部作品, 别的 404 按地址问题报', async () => {
    respond({ error: 'DLSITE_PRODUCT_NOT_FOUND' }, 404)
    await expect(getDlsiteSnapshot('RJ1')).resolves.toBeNull()

    respond({ message: 'Cannot GET /api/dlsite' }, 404)
    await expect(getDlsiteSnapshot('RJ1')).rejects.toMatchObject({
      dependency: 'dlsite',
      scope: 'misconfigured',
      status: 404
    })
  })

  // 原先缺了 data 会被当成「未找到」
  it('应答缺了 data: 形状不符', async () => {
    respond({ result: {} })

    await expect(getDlsiteSnapshot('RJ1')).rejects.toMatchObject({
      dependency: 'dlsite',
      scope: 'request'
    })
  })
})
