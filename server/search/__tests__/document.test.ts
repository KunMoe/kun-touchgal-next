import { describe, expect, it, vi } from 'vitest'

// 对账一次构建全部文档: 搜索文本不读写渲染缓存, 否则每篇简介都会写进 Redis
const { readCacheSpy, writeCacheSpy } = vi.hoisted(() => ({
  readCacheSpy: vi.fn(),
  writeCacheSpy: vi.fn()
}))
vi.mock('~/server/render/markdownHtmlCache', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('~/server/render/markdownHtmlCache')>()
  return {
    ...actual,
    readMarkdownHtmlCache: readCacheSpy.mockImplementation(
      actual.readMarkdownHtmlCache
    ),
    writeMarkdownHtmlCache: writeCacheSpy.mockImplementation(
      actual.writeMarkdownHtmlCache
    )
  }
})

import {
  SEARCH_COUNT_FIELDS,
  SEARCH_INTRODUCTION_MAX_LENGTH,
  computeSearchDocHash,
  markdownToSearchText,
  parseReleasedDate,
  gameToSearchDoc
} from '~/server/search/document'
import { GALGAME_INDEX_SETTINGS } from '~/server/search/settings'
import { toSearchText } from '~/server/search/text'
import type { GameSearchPayload } from '~/server/search/document'

describe('parseReleasedDate', () => {
  it('完整日期解析出年与月', () => {
    expect(parseReleasedDate('2015-02-27')).toEqual({
      releasedYear: '2015',
      releasedMonth: '02'
    })
  })

  it('仅年份时月份为 null', () => {
    expect(parseReleasedDate('2015')).toEqual({
      releasedYear: '2015',
      releasedMonth: null
    })
  })

  it('future/unknown 原样保留', () => {
    expect(parseReleasedDate('future')).toEqual({
      releasedYear: 'future',
      releasedMonth: null
    })
    expect(parseReleasedDate('unknown')).toEqual({
      releasedYear: 'unknown',
      releasedMonth: null
    })
  })

  it('无法解析的值映射为空字符串，不命中任何年份筛选', () => {
    expect(parseReleasedDate('')).toEqual({
      releasedYear: '',
      releasedMonth: null
    })
    expect(parseReleasedDate('garbage')).toEqual({
      releasedYear: '',
      releasedMonth: null
    })
  })
})

describe('markdownToSearchText', () => {
  it('剥离 Markdown 语法与图片，保留文本', async () => {
    const text = await markdownToSearchText(
      '# 标题\n\n**粗体**文本 [链接文字](https://example.com) ![图](x.png)'
    )
    expect(text).toContain('标题')
    expect(text).toContain('粗体文本')
    expect(text).toContain('链接文字')
    expect(text).not.toContain('#')
    expect(text).not.toContain('**')
    expect(text).not.toContain('example.com')
    expect(text).not.toContain('x.png')
  })

  // 与读者在作品页上看到的简介一致: 短代码渲染成卡片 / 播放器, 不是正文
  it('短代码的外链卡片与视频不进索引', async () => {
    const text = await markdownToSearchText(
      '正文\n\n::kun-link{href="https://pan.example.com/s/abc" text="点我前往购买"}\n\n::kun-video{src="https://cdn.example.com/pv.webm"}\n\n支持正版'
    )
    expect(text).toBe('正文 支持正版')
  })

  it('不读写渲染缓存', async () => {
    readCacheSpy.mockClear()
    writeCacheSpy.mockClear()

    expect(await markdownToSearchText('**正文**')).toBe('正文')
    expect(readCacheSpy).not.toHaveBeenCalled()
    expect(writeCacheSpy).not.toHaveBeenCalled()
  })

  it('冒号开头的普通文字照常进索引 (方言只认整行短代码)', async () => {
    expect(
      await markdownToSearchText('发售时间 10:30 开始, Re:Zero 联动。')
    ).toBe('发售时间 10:30 开始, Re:Zero 联动。')
  })

  it('渲染不出来的简介退回原文, 不把降级说明写进索引', async () => {
    const text = await markdownToSearchText(`前文 ${'['.repeat(1100)}`)
    expect(text.startsWith('前文 [[[')).toBe(true)
    expect(text).not.toContain('纯文本显示')
  })

  it('空字符串直接返回', async () => {
    expect(await markdownToSearchText('')).toBe('')
  })

  it('超长文本截断至上限', async () => {
    const text = await markdownToSearchText('字'.repeat(5000))
    expect(text.length).toBe(SEARCH_INTRODUCTION_MAX_LENGTH)
  })

  it('按码点截断: 上限落在代理对中间时不留下孤立代理', async () => {
    // 1999 个 BMP 字符之后是 emoji: 按 UTF-16 码元截到 2000 会只留下它的高位代理
    const text = await markdownToSearchText(
      '字'.repeat(SEARCH_INTRODUCTION_MAX_LENGTH - 1) + '😀'.repeat(10)
    )
    expect(text.isWellFormed()).toBe(true)
    expect([...text]).toHaveLength(SEARCH_INTRODUCTION_MAX_LENGTH)
    expect(text.endsWith('字😀')).toBe(true)
  })
})

// 关联表的一行: 只有另一头的标签 / 会社进文档
const tagLink = (id: number, name: string) => ({
  id: 100 + id,
  tag: { id, name }
})
const companyLink = (
  id: number,
  name: string,
  extra: { alias?: string[] | null; parent_brand?: string[] | null } = {}
) => ({
  id: 200 + id,
  company: { id, name, alias: [], parent_brand: [], ...extra }
})

const basePayload: GameSearchPayload = {
  id: 1024,
  unique_id: 'abcd1234',
  name: 'サノバウィッチ',
  banner: 'sano-banner.avif',
  vndb_id: 'v16044',
  vndb_relation_id: null,
  dlsite_code: null,
  introduction: '**魔女**的故事',
  released: '2015-02-27',
  released_sort: 20150227,
  content_limit: 'sfw',
  type: ['pc'],
  language: ['zh-Hans', 'ja'],
  platform: ['windows'],
  view: 12000,
  download: 3400,
  favorite_count: 500,
  resource_count: 8,
  comment_count: 15,
  created: new Date('2023-11-15T00:00:00Z'),
  resource_update_time: new Date('2024-03-10T00:00:00Z'),
  alias: [{ name: '魔女的夜宴' }, { name: 'sanoba witch' }],
  tag: [tagLink(1, '恋爱'), tagLink(2, '魔女')],
  company: [companyLink(3, 'Yuzusoft')],
  rating_stat: { avg_overall: 8.6, count: 87, weighted: 8.42 }
}

describe('gameToSearchDoc', () => {
  it('完整字段映射', async () => {
    const doc = await gameToSearchDoc(basePayload)
    expect(doc).toEqual({
      id: 1024,
      uniqueId: 'abcd1234',
      name: 'さ の ば う ぃ っ ち',
      banner: 'sano-banner.avif',
      alias: ['魔女的夜宴', 'sanoba witch'],
      tag: ['恋爱', '魔女'],
      company: ['Yuzusoft'],
      introduction: '魔女的故事',
      vndbId: 'v16044',
      vndbRelationId: null,
      dlsiteCode: null,
      tagIds: [1, 2],
      companyIds: [3],
      namePinyin: [],
      aliasPinyin: ['monv', 'monvde', 'monvdeye', 'monvdeyeyan'],
      type: ['pc'],
      language: ['zh-Hans', 'ja'],
      platform: ['windows'],
      contentLimit: 'sfw',
      releasedYear: '2015',
      releasedMonth: '02',
      releasedSort: 20150227,
      created: Math.floor(basePayload.created.getTime() / 1000),
      resourceUpdateTime: Math.floor(
        basePayload.resource_update_time.getTime() / 1000
      ),
      view: 12000,
      download: 3400,
      favoriteCount: 500,
      resourceCount: 8,
      commentCount: 15,
      ratingCount: 87,
      avgRating: 8.6,
      weightedRating: 8.42,
      docHash: expect.stringMatching(/^[0-9a-f]{40}$/)
    })
  })

  // 查询词由 buildSearchQuery 照 toSearchText 规整: 漏掉一个被检索的字段, 它里面的假名就搜不到
  it('被检索的字段都是规整过的文本', async () => {
    const raw = '恋×シンアイ♡彼女'
    const doc = await gameToSearchDoc({
      ...basePayload,
      name: raw,
      alias: [{ name: raw }],
      tag: [tagLink(1, raw)],
      company: [companyLink(3, raw, { alias: [raw], parent_brand: [raw] })],
      introduction: raw,
      vndb_relation_id: 'r123',
      dlsite_code: 'RJ01234567'
    })
    for (const field of GALGAME_INDEX_SETTINGS.searchableAttributes ?? []) {
      const texts = [doc[field as keyof typeof doc]].flat()
      expect(texts, field).not.toEqual([])
      expect(texts, field).toEqual(texts.map((t) => toSearchText(String(t))))
    }
  })

  // 读音键有自己的规整 (pinyin.ts): 交给它的是原文, 不是 toSearchText 之后逐字隔开的假名
  it('读音键分别取作品名与别名的原文', async () => {
    const doc = await gameToSearchDoc({
      ...basePayload,
      name: '千恋＊万花',
      alias: [{ name: '千恋＊万花 ～せんれんばんか～' }, { name: '缘之空' }]
    })

    expect(doc.namePinyin).toEqual([
      'qianlian',
      'qianlianwan',
      'qianlianwanhua',
      'wanhua'
    ])
    expect(doc.aliasPinyin).toEqual([
      'qianlian',
      'qianlianwan',
      'qianlianwanhua',
      'wanhua',
      'yuanzhi',
      'yuanzhikong'
    ])
  })

  // 加一个检索字段会改变全部查询的相关度分数 (attributeRank 按字段总数折算)
  it('读音键是过滤字段, 不是检索字段', () => {
    const { searchableAttributes, filterableAttributes } =
      GALGAME_INDEX_SETTINGS

    expect(filterableAttributes).toEqual(
      expect.arrayContaining(['namePinyin', 'aliasPinyin'])
    )
    expect(searchableAttributes).not.toContain('namePinyin')
    expect(searchableAttributes).not.toContain('aliasPinyin')
  })

  // 正式名多是罗马字, 访客搜的是俗名: 「柚子社」只写在会社的别名里
  it('会社一栏写正式名、别名与母品牌, 正式名在前', async () => {
    const doc = await gameToSearchDoc({
      ...basePayload,
      company: [
        companyLink(3, 'Yuzusoft', {
          alias: ['柚子社', 'ゆずソフト'],
          parent_brand: ['junos']
        }),
        companyLink(4, 'TYPE-MOON', { alias: ['型月'] })
      ]
    })
    expect(doc.company).toEqual([
      'Yuzusoft',
      'TYPE MOON',
      '柚子社',
      'ゆ ず そ ふ と',
      '型月',
      'junos'
    ])
    // 过滤用的 id 只有关联的会社本身
    expect(doc.companyIds).toEqual([3, 4])
  })

  it('会社一栏规整之后相同的只留一份, 变空的不要', async () => {
    const doc = await gameToSearchDoc({
      ...basePayload,
      company: [
        // 全角写法的别名规整后与正式名相同; 只有符号的别名规整后是空串
        companyLink(3, 'Key', { alias: ['Ｋｅｙ', '☆'], parent_brand: ['va'] }),
        // 同一个母品牌; 没有默认值的数组列建行时省略就是 NULL
        companyLink(4, 'Tone Work', { alias: null, parent_brand: ['va'] })
      ]
    })
    expect(doc.company).toEqual(['Key', 'Tone Work', 'va'])
  })

  it('空关联与缺失评分统计取默认值', async () => {
    const doc = await gameToSearchDoc({
      ...basePayload,
      alias: [],
      tag: [],
      company: [],
      rating_stat: null,
      introduction: '',
      released: 'unknown',
      released_sort: null
    })
    expect(doc.alias).toEqual([])
    expect(doc.tagIds).toEqual([])
    expect(doc.companyIds).toEqual([])
    expect(doc.ratingCount).toBe(0)
    expect(doc.avgRating).toBe(0)
    expect(doc.weightedRating).toBe(0)
    expect(doc.introduction).toBe('')
    expect(doc.releasedYear).toBe('unknown')
    expect(doc.releasedMonth).toBeNull()
    expect(doc.releasedSort).toBeNull()
  })
})

describe('computeSearchDocHash 文档摘要', () => {
  const hashOf = async (payload: GameSearchPayload) =>
    (await gameToSearchDoc(payload)).docHash

  it('计数字段变化不改变摘要: 它们由计数刷新任务单独写入', async () => {
    const base = await hashOf(basePayload)
    const counted = await hashOf({
      ...basePayload,
      view: 1,
      download: 2,
      favorite_count: 3,
      resource_count: 4,
      comment_count: 5,
      rating_stat: { avg_overall: 1, count: 1, weighted: 6.34 }
    })
    expect(counted).toBe(base)
  })

  it('摘要剔除的恰好是全部计数字段', async () => {
    const doc = await gameToSearchDoc(basePayload)
    const { docHash, ...rest } = doc
    for (const field of SEARCH_COUNT_FIELDS) {
      expect(computeSearchDocHash({ ...rest, [field]: -1 })).toBe(docHash)
    }
    expect(computeSearchDocHash({ ...rest, releasedSort: 1 })).not.toBe(docHash)
  })

  it.each([
    ['标签改名', { tag: [tagLink(1, '纯爱'), basePayload.tag[1]] }],
    ['会社改指', { company: [companyLink(4, 'Yuzusoft')] }],
    [
      '会社的别名变化',
      { company: [companyLink(3, 'Yuzusoft', { alias: ['柚子社'] })] }
    ],
    [
      '会社的母品牌变化',
      { company: [companyLink(3, 'Yuzusoft', { parent_brand: ['junos'] })] }
    ],
    ['别名变化', { alias: [{ name: '魔女的夜宴' }] }],
    ['简介变化', { introduction: '**魔女**的故事续' }],
    ['分级变化', { content_limit: 'nsfw' }],
    ['资源更新时间变化', { resource_update_time: new Date('2025-01-01') }]
  ])('%s 改变摘要', async (_name, overrides) => {
    expect(await hashOf({ ...basePayload, ...overrides })).not.toBe(
      await hashOf(basePayload)
    )
  })

  it('关联的返回顺序不影响摘要 (关联查询没有 orderBy)', async () => {
    const reordered = await hashOf({
      ...basePayload,
      alias: [...basePayload.alias].reverse(),
      tag: [...basePayload.tag].reverse(),
      language: ['ja', 'zh-Hans']
    })
    expect(reordered).toBe(await hashOf(basePayload))
  })
})
