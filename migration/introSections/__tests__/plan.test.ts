import { describe, expect, it } from 'vitest'
import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { planIntroSections } from '~/migration/introSections/plan'
import type { IntroSectionsPlan } from '~/migration/introSections/plan'

const BODY = '这是一段足够长的游戏介绍正文, 用来当作简介。'
const IMG = (name: string) =>
  `![](https://img.example.test/uploads/${name}.avif)`
const URL_OF = (name: string) => `https://img.example.test/uploads/${name}.avif`
const VIDEO = 'https://img.example.test/uploads/pv.mp4'
const PV = `::kun-video{src="${VIDEO}"}`

const plan = (introduction: string, pvLink: string | null = null) =>
  planIntroSections({ introduction, pvLink })

const migrated = (result: IntroSectionsPlan) => {
  if (result.kind !== 'migrate') {
    throw new Error(`期望 migrate, 实际是 ${JSON.stringify(result)}`)
  }
  return result
}

describe('planIntroSections: 三段齐全', () => {
  // 库里的常见写法: 标题行 CRLF, 段与段之间夹着 LF
  const source = `## 游戏介绍\r\n\r\n${BODY}\n\n## 游戏截图\r\n\r\n${IMG('a')}\r\n\r\n${IMG('b')}\r\n\r\n${IMG('c')}\n\n## PV鉴赏\r\n\r\n${PV}`

  it('简介只剩正文, 截图按原文先后, 视频进 pv_link', () => {
    const result = migrated(plan(source))
    expect(result.introduction).toBe(BODY)
    expect(result.screenshots).toEqual([URL_OF('a'), URL_OF('b'), URL_OF('c')])
    expect(result.pvLink).toBe(VIDEO)
    expect(result.events).toEqual([
      { type: 'screenshots', count: 3 },
      { type: 'pv', link: VIDEO }
    ])
    expect(result.shortIntroduction).toBe(false)
    expect(result.headingLeft).toBe(false)
  })

  it('removed 是被删两段的原文, 逐字节', () => {
    const result = migrated(plan(source))
    expect(result.removed).toEqual([
      `## 游戏截图\r\n\r\n${IMG('a')}\r\n\r\n${IMG('b')}\r\n\r\n${IMG('c')}\n\n`,
      `## PV鉴赏\r\n\r\n${PV}`
    ])
  })

  it('拆过的结果再规划一遍是不用动', () => {
    const result = migrated(plan(source))
    expect(plan(result.introduction, result.pvLink ?? null)).toEqual({
      kind: 'untouched'
    })
  })
})

describe('planIntroSections: 游戏介绍的标题', () => {
  it('只有「游戏介绍」一段时只删标题行', () => {
    const result = migrated(plan(`## 游戏介绍\r\n\r\n${BODY}\r\n\r\n第二段。`))
    expect(result.introduction).toBe(`${BODY}\r\n\r\n第二段。`)
    expect(result.removed).toEqual([])
    expect(result.screenshots).toEqual([])
    expect(result.pvLink).toBeUndefined()
    expect(result.events).toEqual([])
  })

  it('正文里的小标题与段内的写法逐字节保留', () => {
    const body = `${BODY}\r\n\r\n#### 关于这款游戏\r\n\r\n- 列表项\r\n- **加粗**  \r\n换行`
    expect(migrated(plan(`## 游戏介绍\r\n\r\n${body}`)).introduction).toBe(body)
  })

  it('前面有空行的标题仍算开头', () => {
    expect(migrated(plan(`\n\n## 游戏介绍\n\n${BODY}`)).introduction).toBe(BODY)
  })

  it('不在开头的「游戏介绍」是正文的一部分, 留着并标出来', () => {
    const result = migrated(
      plan(`## 游戏介绍\n\n${BODY}\n\n## 游戏介绍\n\n又写了一遍。`)
    )
    expect(result.introduction).toBe(`${BODY}\n\n## 游戏介绍\n\n又写了一遍。`)
    expect(result.headingLeft).toBe(true)
  })

  it('没有开头的标题也照样拆后面两段', () => {
    const result = migrated(
      plan(`${BODY}\n\n## 游戏截图\n\n${IMG('a')}\n\n## PV鉴赏\n\n${PV}\n`)
    )
    expect(result.introduction).toBe(BODY)
    expect(result.screenshots).toEqual([URL_OF('a')])
    expect(result.pvLink).toBe(VIDEO)
  })

  it('拆完之后短于 10 个字符的标出来', () => {
    const result = migrated(
      plan(`## 游戏介绍\n\n雨夜\n\n## 游戏截图\n\n${IMG('a')}`)
    )
    expect(result.introduction).toBe('雨夜')
    expect(result.shortIntroduction).toBe(true)
  })
})

describe('planIntroSections: 不用动的', () => {
  it.each([
    ['没有任何标题', BODY],
    ['正文里只是提到这几个词', `${BODY}\n\n游戏截图与 PV鉴赏见官网。`],
    ['三级标题不是这三段', `### 游戏截图\n\n${IMG('a')}`],
    ['井号后面没有空格的不是标题', `##游戏介绍\n\n${BODY}`],
    ['空简介', '\n\n\n']
  ])('%s', (_, introduction) => {
    expect(plan(introduction)).toEqual({ kind: 'untouched' })
  })
})

describe('planIntroSections: 游戏截图段', () => {
  it('地址两边的空白与同一段里的多张图都认', () => {
    const result = migrated(
      plan(
        `## 游戏介绍\n\n${BODY}\n\n## 游戏截图\n\n![](${URL_OF('a')} )\n${IMG('b')}\n`
      )
    )
    expect(result.screenshots).toEqual([URL_OF('a'), URL_OF('b')])
  })

  it('截图段到下一个标题为止, 后面的内容留在简介里', () => {
    const result = migrated(
      plan(
        `## 游戏介绍\n\n${BODY}\n\n## 游戏截图\n\n${IMG('a')}\n\n### 补充说明\n\n正文继续。`
      )
    )
    expect(result.introduction).toBe(`${BODY}\n\n### 补充说明\n\n正文继续。`)
    expect(result.screenshots).toEqual([URL_OF('a')])
  })

  it('空的截图段只删段', () => {
    const result = migrated(plan(`## 游戏介绍\n\n${BODY}\n\n## 游戏截图\n\n`))
    expect(result.introduction).toBe(BODY)
    expect(result.screenshots).toEqual([])
    expect(result.events).toEqual([{ type: 'noScreenshots' }])
  })

  it.each([
    ['夹着文字', `${IMG('a')}\n\n这是一段说明`],
    ['只有一个反斜杠', `${IMG('a')}\n\n\\`],
    ['图片套在链接里', `[${IMG('a')}](https://example.test)`],
    ['是列表', `- ${IMG('a')}`]
  ])('段里有图片之外的内容时整条不动: %s', (_, body) => {
    expect(plan(`## 游戏介绍\n\n${BODY}\n\n## 游戏截图\n\n${body}\n`)).toEqual({
      kind: 'unrecognized',
      reason: '「游戏截图」下有图片之外的内容'
    })
  })

  it.each([
    ['相对地址', '![](/uploads/a.avif)'],
    ['没有协议头', '![](img.example.test/a.avif)'],
    ['套了两层的图片', `![](${IMG('a')})`]
  ])('图片地址不是 http(s) 网址时整条不动: %s', (_, image) => {
    const result = plan(`## 游戏介绍\n\n${BODY}\n\n## 游戏截图\n\n${image}\n`)
    expect(result.kind).toBe('unrecognized')
  })

  it('超过一个游戏的截图上限时整条不动', () => {
    const images = Array.from({ length: GAME_SCREENSHOT_LIMIT + 1 }, (_, i) =>
      IMG(`s${i}`)
    ).join('\n\n')
    expect(plan(`## 游戏截图\n\n${images}`).kind).toBe('unrecognized')
  })

  it('两个截图段的图片接在一起', () => {
    const result = migrated(
      plan(`## 游戏截图\n\n${IMG('a')}\n\n## 游戏截图\n\n${IMG('b')}`)
    )
    expect(result.introduction).toBe('')
    expect(result.screenshots).toEqual([URL_OF('a'), URL_OF('b')])
  })
})

describe('planIntroSections: PV鉴赏段', () => {
  const withPv = (body: string) =>
    `## 游戏介绍\n\n${BODY}\n\n## PV鉴赏\n\n${body}`

  it('没填地址的短代码与空段只删段', () => {
    for (const body of ['::kun-video{src=""}', '']) {
      const result = migrated(plan(withPv(body)))
      expect(result.introduction).toBe(BODY)
      expect(result.pvLink).toBeUndefined()
      expect(result.events).toEqual([{ type: 'pvEmpty' }])
    }
  })

  it('端口留空的地址照原样存', () => {
    const link = 'https://img.example.test:/uploads/pv.mp4'
    expect(migrated(plan(withPv(`::kun-video{src="${link}"}`))).pvLink).toBe(
      link
    )
  })

  it('条目已经有 pv_link 时保留已存的, 段照删', () => {
    const kept = 'https://img.example.test/kept.mp4'
    const result = migrated(plan(withPv(PV), kept))
    expect(result.introduction).toBe(BODY)
    expect(result.pvLink).toBeUndefined()
    expect(result.events).toEqual([{ type: 'pvKept', link: VIDEO, kept }])
  })

  it('与已存的 pv_link 相同时不记事件', () => {
    const result = migrated(plan(withPv(PV), VIDEO))
    expect(result.pvLink).toBeUndefined()
    expect(result.events).toEqual([])
  })

  it('存不进 pv_link 的地址不保存, 段照删', () => {
    const link = `https://img.example.test/${'a'.repeat(1007)}.mp4`
    const result = migrated(plan(withPv(`::kun-video{src="${link}"}`)))
    expect(result.introduction).toBe(BODY)
    expect(result.pvLink).toBeUndefined()
    expect(result.events).toEqual([{ type: 'pvInvalid', link }])
  })

  it.each([
    ['两行短代码', `${PV}\n\n${PV}`, '「PV鉴赏」下不止一行内容'],
    ['不是短代码', '视频见官网', '「PV鉴赏」下的那一行不是 kun-video 短代码'],
    [
      '协议不是 http(s) 的短代码',
      '::kun-video{src="javascript:alert(1)"}',
      '「PV鉴赏」下的那一行不是 kun-video 短代码'
    ],
    [
      '别的短代码',
      '::kun-link{href="https://example.test" text="官网"}',
      '「PV鉴赏」下的那一行不是 kun-video 短代码'
    ]
  ])('认不出时整条不动: %s', (_, body, reason) => {
    expect(plan(withPv(body))).toEqual({ kind: 'unrecognized', reason })
  })

  it('有一段认不出时, 认得出的截图段也不拆', () => {
    expect(
      plan(
        `## 游戏介绍\n\n${BODY}\n\n## 游戏截图\n\n${IMG('a')}\n\n## PV鉴赏\n\n视频见官网`
      ).kind
    ).toBe('unrecognized')
  })

  it('第二个 PV 段看得到第一个存进来的值', () => {
    const second = 'https://img.example.test/uploads/pv2.mp4'
    const result = migrated(
      plan(`## PV鉴赏\n\n${PV}\n\n## PV鉴赏\n\n::kun-video{src="${second}"}`)
    )
    expect(result.pvLink).toBe(VIDEO)
    expect(result.events).toEqual([
      { type: 'pv', link: VIDEO },
      { type: 'pvKept', link: second, kept: VIDEO }
    ])
  })
})
