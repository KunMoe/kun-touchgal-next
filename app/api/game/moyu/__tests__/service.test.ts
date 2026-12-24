import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getKvMock, setKvMock, gameFindFirstMock, fetchMock, abuseGateMock } =
  vi.hoisted(() => ({
    getKvMock: vi.fn(),
    setKvMock: vi.fn(),
    gameFindFirstMock: vi.fn(),
    fetchMock: vi.fn(),
    abuseGateMock: vi.fn()
  }))

vi.mock('~/lib/redis', () => ({
  getKv: getKvMock,
  setKv: setKvMock
}))

vi.mock('~/server/abuse/budget', () => ({ kunAbuseGate: abuseGateMock }))

vi.mock('~/prisma', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { first: gameFindFirstMock }
  })
)

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'
import { KUN_MARKDOWN_PROFILES } from '~/server/render/profiles'
import { getMoyuPatchResources } from '../service'

// 缓存的是渲染结果: 键里带 note profile 的版本, 渲染策略递增后旧列表不再被读到
const CACHE_KEY = `moyu:patch-resource:v2:n${KUN_MARKDOWN_PROFILES.note.version}:v4145`
const TRUNCATED = '<p>……（备注较长, 未完整显示）</p>'

const resource = {
  id: '10463',
  patch_id: '11617',
  name: '汉化补丁',
  storage: 's3',
  size: '0.571 MB',
  model_name: '',
  localization_group_name: '',
  note: '',
  type: ['manual'],
  language: ['zh-Hans'],
  platform: ['windows'],
  download_count: 0,
  web_url: 'https://www.moyu.moe/resource/10463',
  created_at: '2025-11-02T09:14:33Z',
  updated_at: '2026-08-29T02:51:07Z',
  publisher: {
    id: '1',
    name: 'kun',
    avatar_url: '',
    web_url: 'https://www.moyu.moe/user/1'
  }
}

// 回给页面的形状: 备注是渲染后的 HTML, 原文不带
const { note: _note, ...withoutNote } = resource
const rendered = { ...withoutNote, noteHtml: '' }

const upstreamList = (resources: unknown[]) =>
  jsonResponse({
    object: 'list',
    items: [{ id: '11617', vndb_id: 'v4145', resources }],
    next_cursor: null,
    total: null,
    missing: []
  })

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })

describe('getMoyuPatchResources', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('KUN_NEXTMOE_API_BASE', 'https://api.nextmoe.dev')
    vi.stubEnv('KUN_NEXTMOE_API_KEY', 'nmk_live_test')
    getKvMock.mockResolvedValue(null)
    setKvMock.mockResolvedValue(undefined)
    gameFindFirstMock.mockResolvedValue({ id: 1 })
    abuseGateMock.mockResolvedValue(null)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('未配置密钥时直接返回空且不触发出站请求', async () => {
    vi.stubEnv('KUN_NEXTMOE_API_KEY', '')

    await expect(getMoyuPatchResources('v4145')).resolves.toEqual([])
    expect(getKvMock).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('命中缓存时不查库也不请求上游', async () => {
    getKvMock.mockResolvedValue(JSON.stringify([rendered]))

    await expect(getMoyuPatchResources('v4145')).resolves.toEqual([rendered])
    expect(getKvMock).toHaveBeenCalledWith(CACHE_KEY)
    expect(gameFindFirstMock).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('本站未收录的 vndb_id 不请求上游', async () => {
    gameFindFirstMock.mockResolvedValue(null)

    await expect(getMoyuPatchResources('v4145')).resolves.toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('以 refs + nsfw=true + include 请求上游并缓存首个补丁页的资源', async () => {
    fetchMock.mockResolvedValue(upstreamList([resource]))

    await expect(getMoyuPatchResources('v4145')).resolves.toEqual([rendered])

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(url.origin + url.pathname).toBe(
      'https://api.nextmoe.dev/v2/moyu/patches'
    )
    expect(url.searchParams.get('refs')).toBe('vndb:v4145')
    expect(url.searchParams.get('nsfw')).toBe('true')
    expect(url.searchParams.get('include')).toBe('resources,publisher')
    expect(init.headers).toEqual({ Authorization: 'Bearer nmk_live_test' })
    expect(setKvMock).toHaveBeenCalledWith(
      CACHE_KEY,
      JSON.stringify([rendered]),
      30 * 60
    )
  })

  // 备注是别的站点用户写的 markdown: 与本站资源备注走同一条管线, 进缓存、回给页面的都是
  // 净化后的 HTML (T59 之前由浏览器现渲染, 链接不带外链标记)
  it('备注在写缓存之前渲染成净化后的 HTML, 原文不下发', async () => {
    fetchMock.mockResolvedValue(
      upstreamList([
        {
          ...resource,
          note: '**安装说明** 见 [发布页](https://example.com/a)\n\n<script>alert(1)</script>'
        },
        resource
      ])
    )

    const result = await getMoyuPatchResources('v4145')

    expect(result).toEqual([
      {
        ...rendered,
        noteHtml:
          '<p><strong>安装说明</strong> 见 <a href="https://example.com/a" data-kun-external-link="" data-href="https://example.com/a" data-text="发布页">发布页</a></p>'
      },
      rendered
    ])
    expect(result[0]).not.toHaveProperty('note')
    expect(setKvMock).toHaveBeenCalledExactlyOnceWith(
      CACHE_KEY,
      JSON.stringify(result),
      30 * 60
    )
    // 渲染结果只随列表进缓存, 不另读写按内容的渲染缓存
    expect(getKvMock).toHaveBeenCalledExactlyOnceWith(CACHE_KEY)
  })

  // 原始 HTML 本来就进不了树, 上一条证明不了净化在起作用; 这两种是只有净化才摘得掉的
  it('备注里的危险地址被净化掉', async () => {
    fetchMock.mockResolvedValue(
      upstreamList([
        {
          ...resource,
          note: '[点我](javascript:alert(1)) ![图](data:image/svg+xml;base64,AAAA)'
        }
      ])
    )

    const [row] = (await getMoyuPatchResources('v4145')) as {
      noteHtml: string
    }[]

    expect(row.noteHtml).toBe(
      '<p><a>点我</a> <img alt="图" loading="lazy" decoding="async"></p>'
    )
  })

  // 走的是资源备注的 profile: 不解析短代码。换成简介的 profile 会把第三方内容渲染成链接卡片
  // 与播放器, 换成评论的会把这一行吞掉
  it('备注里的短代码按原文显示', async () => {
    fetchMock.mockResolvedValue(
      upstreamList([{ ...resource, note: '::kun-video{src="x"}' }])
    )

    const [row] = (await getMoyuPatchResources('v4145')) as {
      noteHtml: string
    }[]

    expect(row.noteHtml).toBe('<p>::kun-video{src="x"}</p>')
  })

  // 类型只是对应答的断言: 一行坏数据不该让整份列表变成 500
  it('note 不是字符串的资源按没写备注处理', async () => {
    const { note: _dropped, ...missing } = resource
    fetchMock.mockResolvedValue(
      upstreamList([
        { ...resource, note: null },
        missing,
        { ...resource, note: 42 },
        { ...resource, note: '正常的备注' }
      ])
    )

    await expect(getMoyuPatchResources('v4145')).resolves.toEqual([
      rendered,
      rendered,
      rendered,
      { ...rendered, noteHtml: '<p>正常的备注</p>' }
    ])
    expect(setKvMock).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['资源行是 null', [null]],
    ['resources 不是数组', { length: 1 }]
  ])(
    '上游应答的形状不对 (%s) 时与请求失败同样处理',
    async (_name, resources) => {
      fetchMock.mockResolvedValue(
        jsonResponse({
          object: 'list',
          items: [{ id: '11617', vndb_id: 'v4145', resources }]
        })
      )

      await expect(getMoyuPatchResources('v4145')).resolves.toBe(
        '获取鲲 Galgame 补丁资源失败'
      )
      expect(setKvMock).not.toHaveBeenCalled()
      expect(kunLog).toHaveBeenCalledWith(
        'external.request_failed',
        { source: 'moyu', id: 'v4145' },
        expect.any(Error)
      )
    }
  )

  // 上游契约没有给 note 设上限, 而渲染是同步的 CPU 开销: 进管线的长度不超过本站资源备注的上限
  it('超过本站备注上限的备注只渲染开头部分', async () => {
    const atLimit = '字'.repeat(10007)
    fetchMock.mockResolvedValue(
      upstreamList([
        { ...resource, note: atLimit },
        { ...resource, note: `${atLimit}超出的部分` }
      ])
    )

    const result = (await getMoyuPatchResources('v4145')) as {
      noteHtml: string
    }[]

    expect(result[0].noteHtml).toBe(`<p>${atLimit}</p>`)
    expect(result[1].noteHtml).toBe(`<p>${atLimit}</p>\n${TRUNCATED}`)
  })

  // 单条有上限还不够: 一份列表里可以有很多条。合计 5 条写满的量, 用完之后的备注不再解析
  it('一份列表的备注合计超过预算时, 后面的只显示到预算用完为止', async () => {
    const full = '字'.repeat(10007)
    fetchMock.mockResolvedValue(
      upstreamList([
        ...Array.from({ length: 4 }, () => ({ ...resource, note: full })),
        { ...resource, note: '字'.repeat(5000) },
        { ...resource, note: full },
        { ...resource, note: full },
        { ...resource, note: '' }
      ])
    )

    const result = (await getMoyuPatchResources('v4145')) as {
      noteHtml: string
    }[]

    expect(result.map((row) => row.noteHtml)).toEqual([
      ...Array.from({ length: 4 }, () => `<p>${full}</p>`),
      `<p>${'字'.repeat(5000)}</p>`,
      `<p>${'字'.repeat(5007)}</p>\n${TRUNCATED}`,
      TRUNCATED,
      ''
    ])
  })

  // 渲染是同步的: 不让出的话, 一份列表的全部备注会连成一次阻塞 (10 条最坏形状约 5 秒)
  it('每渲染一条备注让出一次事件循环', async () => {
    const immediate = vi.spyOn(globalThis, 'setImmediate')
    const yields = async (count: number) => {
      fetchMock.mockResolvedValue(
        upstreamList(
          Array.from({ length: count }, () => ({ ...resource, note: '备注' }))
        )
      )
      immediate.mockClear()
      await getMoyuPatchResources('v4145')
      return immediate.mock.calls.length
    }

    const one = await yields(1)
    const six = await yields(6)
    immediate.mockRestore()

    expect(six - one).toBe(5)
  })

  // 上限按码点数: 代理对不会被从中间切开, 码元数超了而码点数没超的备注原样渲染
  it('截断不切开代理对', async () => {
    const emoji = '😀'.repeat(10007)
    fetchMock.mockResolvedValue(
      upstreamList([
        { ...resource, note: emoji },
        { ...resource, note: `${emoji}😀` }
      ])
    )

    const result = (await getMoyuPatchResources('v4145')) as {
      noteHtml: string
    }[]

    expect(result[0].noteHtml).toBe(`<p>${emoji}</p>`)
    expect(result[1].noteHtml).toBe(`<p>${emoji}</p>\n${TRUNCATED}`)
  })

  it('上游未收录该游戏时返回空并缓存空结果', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        object: 'list',
        items: [],
        next_cursor: null,
        total: null,
        missing: ['vndb:v4145']
      })
    )

    await expect(getMoyuPatchResources('v4145')).resolves.toEqual([])
    expect(setKvMock).toHaveBeenCalledWith(CACHE_KEY, '[]', 30 * 60)
  })

  it('上游报错时返回错误消息且不写缓存', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ status: 429, code: 'RATE_LIMITED' }, 429)
    )

    await expect(getMoyuPatchResources('v4145')).resolves.toBe(
      '获取鲲 Galgame 补丁资源失败'
    )
    expect(setKvMock).not.toHaveBeenCalled()
    expect(kunLog).toHaveBeenCalledWith(
      'external.request_failed',
      { source: 'moyu', id: 'v4145' },
      expect.any(Error)
    )
  })

  // 整站共用一把每分钟 60 次的密钥 (X05-04): 只在真要打上游时扣, 游客按全站计
  it('缓存未命中、真要请求上游时先扣整站预算', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ object: 'list', items: [], next_cursor: null, total: 0 })
    )

    await getMoyuPatchResources('v4145')

    expect(abuseGateMock).toHaveBeenCalledExactlyOnceWith(
      ['upstream.moyu'],
      'anonymous'
    )
    expect(abuseGateMock.mock.invocationCallOrder[0]).toBeLessThan(
      fetchMock.mock.invocationCallOrder[0]
    )
  })

  it('整站预算用完时返回文案, 不请求上游也不写缓存', async () => {
    abuseGateMock.mockResolvedValue('当前使用的人太多, 请 20 秒后再试')

    await expect(getMoyuPatchResources('v4145')).resolves.toBe(
      '当前使用的人太多, 请 20 秒后再试'
    )
    expect(fetchMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })

  it('命中缓存与未收录的 vndb_id 都不扣预算', async () => {
    getKvMock.mockResolvedValueOnce(JSON.stringify([resource]))
    await getMoyuPatchResources('v4145')
    gameFindFirstMock.mockResolvedValueOnce(null)
    await getMoyuPatchResources('v9999')

    expect(abuseGateMock).not.toHaveBeenCalled()
  })

  it('读缓存失败时降级为直接请求上游', async () => {
    getKvMock.mockRejectedValue(new Error('redis down'))
    fetchMock.mockResolvedValue(
      jsonResponse({
        object: 'list',
        items: [],
        next_cursor: null,
        total: null
      })
    )

    await expect(getMoyuPatchResources('v4145')).resolves.toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
