import { beforeEach, describe, expect, it, vi } from 'vitest'

const { gameFindUniqueMock } = vi.hoisted(() => ({
  gameFindUniqueMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { first: gameFindUniqueMock }
  })
)

import { getGalgameForRewrite } from '../rewriteData'
import {
  galgameEditFieldsFromRow,
  galgameEditFingerprint
} from '../_editFields'

const makeRow = () => ({
  id: 5,
  unique_id: 'abcd1234',
  banner: 'https://example.com/patch/5/banner/banner.avif',
  name: '测试 Galgame',
  introduction: '# 标题\n\n这是一段足够长的游戏介绍文本',
  content_limit: 'nsfw',
  released: '2026-01-01',
  vndb_id: 'v19658' as string | null,
  vndb_relation_id: null as string | null,
  bangumi_id: 123456 as number | null,
  steam_id: null as number | null,
  dlsite_code: 'RJ123456' as string | null,
  official_link: 'https://example.com/game' as string | null,
  pv_link: 'https://example.com/pv.mp4' as string | null,
  alias: [{ name: 'ルーパーズ' }, { name: 'LOOPERS' }],
  tag: [
    { tag: { id: 12, name: '治愈，催泪' } },
    { tag: { id: 3, name: '纯爱' } }
  ],
  screenshot: [
    { id: 31, url: 'https://example.com/a.avif' },
    { id: 32, url: 'https://example.com/b.avif' }
  ]
})

beforeEach(() => {
  vi.resetAllMocks()
})

describe('getGalgameForRewrite', () => {
  it('把库里的行映射成表单基线', async () => {
    gameFindUniqueMock.mockResolvedValue(makeRow())

    expect(await getGalgameForRewrite('abcd1234')).toEqual({
      id: 5,
      uniqueId: 'abcd1234',
      banner: 'https://example.com/patch/5/banner/banner.avif',
      name: '测试 Galgame',
      introduction: '# 标题\n\n这是一段足够长的游戏介绍文本',
      released: '2026-01-01',
      contentLimit: 'nsfw',
      alias: ['ルーパーズ', 'LOOPERS'],
      externalIds: {
        vndbId: 'v19658',
        vndbRelationId: '',
        bangumiId: '123456',
        steamId: '',
        dlsiteCode: 'RJ123456'
      },
      officialLink: 'https://example.com/game',
      pvLink: 'https://example.com/pv.mp4',
      // 现存标签带 id, 名字原样 (含逗号的不拆)
      tags: [
        { id: 12, name: '治愈，催泪' },
        { id: 3, name: '纯爱' }
      ],
      screenshots: [
        { id: 31, url: 'https://example.com/a.avif' },
        { id: 32, url: 'https://example.com/b.avif' }
      ],
      baseFingerprint: galgameEditFingerprint(
        galgameEditFieldsFromRow(makeRow())
      )
    })
  })

  // 别名的顺序进指纹, 标签按关联的先后、截图按上传的先后展示: 三处都要显式排序, 不能靠库的默认顺序
  it('按 unique_id 直接读库, 别名、标签关联与截图都按 id 升序', async () => {
    gameFindUniqueMock.mockResolvedValue(makeRow())

    await getGalgameForRewrite('abcd1234')

    expect(gameFindUniqueMock).toHaveBeenCalledTimes(1)
    const args = gameFindUniqueMock.mock.calls[0][0]
    expect(args.where).toEqual({ unique_id: 'abcd1234' })
    expect(args.select.banner).toBe(true)
    expect(args.select.official_link).toBe(true)
    expect(args.select.pv_link).toBe(true)
    expect(args.select.alias).toEqual({
      select: { name: true },
      orderBy: [{ id: 'asc' }]
    })
    expect(args.select.tag).toEqual({
      select: { id: true, tag: { select: { id: true, name: true } } },
      orderBy: [{ id: 'asc' }]
    })
    expect(args.select.screenshot).toEqual({
      select: { id: true, url: true },
      orderBy: [{ id: 'asc' }]
    })
  })

  it('没有外部 ID、官方链接、别名、标签与截图的条目映射成空串与空数组', async () => {
    gameFindUniqueMock.mockResolvedValue({
      ...makeRow(),
      vndb_id: null,
      bangumi_id: null,
      dlsite_code: null,
      official_link: null,
      pv_link: null,
      alias: [],
      tag: [],
      screenshot: []
    })

    const initial = await getGalgameForRewrite('abcd1234')

    expect(initial?.externalIds).toEqual({
      vndbId: '',
      vndbRelationId: '',
      bangumiId: '',
      steamId: '',
      dlsiteCode: ''
    })
    expect(initial?.officialLink).toBe('')
    expect(initial?.pvLink).toBe('')
    expect(initial?.alias).toEqual([])
    expect(initial?.tags).toEqual([])
    expect(initial?.screenshots).toEqual([])
  })

  it('条目不存在时返回 null', async () => {
    gameFindUniqueMock.mockResolvedValue(null)

    expect(await getGalgameForRewrite('deadbeef')).toBeNull()
  })
})
