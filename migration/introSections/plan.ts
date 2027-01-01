import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { readKunDirective } from '~/utils/markdown/kunDialect'
import { createKunSyntaxProcessor } from '~/utils/markdown/kunSyntax'
import { kunWebUrlSchema } from '~/validations/env-url'
import { pvLinkSchema } from '~/validations/edit'
import type { Node } from 'unist'

// 一次性迁移「游戏介绍 / 游戏截图 / PV鉴赏」三段的规划器: 只算, 不碰库。命令行入口 (migrate.ts) 把
// 条目逐条交给它, 拿到「简介删成什么样、要建哪些截图行、pv_link 写什么、要记下哪些事」再去执行。
//
// 这三段是发布者沿用的惯例, 不是本站的模板: 简介里三个二级标题, 「游戏介绍」下面是正文, 「游戏截图」
// 下面是几张图片, 「PV鉴赏」下面是一行 kun-video 短代码。拆开之后:
//   - 开头的「## 游戏介绍」标题删掉 (作品页的模块自己有标题), 它下面的正文留在简介里
//   - 「## 游戏截图」整段删掉, 图片地址按原文的先后变成 game_screenshot 的行
//   - 「## PV鉴赏」整段删掉, 视频地址进 game.pv_link
// 认段从严: 截图段里只能有图片, PV 段里只能有一行 kun-video; 有一段认不出就整条不动、进报告, 由人
// 来看。删段按原文偏移删, 段外的文字逐字节保留 (只去掉全文首尾的空白, 与提交时的 trim 一致) ——
// 不经 markdown 序列化, 否则一万多条简介的写法会被顺带统一

// 候选条目的查询条件取这三个词 (migrate.ts): 取宽, 正文里只是提到它们的条目在这里判成不用动
export const INTRO_SECTION_MARKERS = ['游戏介绍', '游戏截图', 'PV鉴赏'] as const

// 与 validations/edit.ts 里简介的下限一致: 拆完之后短于它的条目, 下次编辑要先补简介才存得进去
const INTRODUCTION_MIN_LENGTH = 10

// game_screenshot.url 的列宽
const SCREENSHOT_URL_MAX_LENGTH = 1007

// 行首至多 3 个空格仍是标题 (CommonMark); 行尾的空格不算内容
const INTRO_HEADING = /^ {0,3}##[ \t]+游戏介绍[ \t]*$/
const SCREENSHOT_HEADING = /^ {0,3}##[ \t]+游戏截图[ \t]*$/
const PV_HEADING = /^ {0,3}##[ \t]+PV鉴赏[ \t]*$/
const ATX_HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/
const BLANK_LINE = /^[ \t]*$/

interface SourceLine {
  // 原文里的偏移: 这一行的行首
  start: number
  // 不含行尾的换行 (\n 或 \r\n)
  text: string
}

const splitLines = (source: string) => {
  const lines: SourceLine[] = []
  let start = 0
  while (start <= source.length) {
    const newline = source.indexOf('\n', start)
    const stop = newline === -1 ? source.length : newline
    lines.push({ start, text: source.slice(start, stop).replace(/\r$/, '') })
    start = stop + 1
  }
  return lines
}

interface Section {
  kind: 'screenshot' | 'pv'
  // 原文里的偏移: 从标题行的行首到下一个标题的行首 (或文末)
  start: number
  end: number
  // 标题之下、下一个标题之前的原文
  body: string
}

// edit: 地址没填的 kun-video 也保留成节点。那是没填完的投稿模板, 段照样要删
const syntax = createKunSyntaxProcessor('edit').freeze()

interface ParentNode extends Node {
  children: Node[]
}

const parseBlocks = (body: string) =>
  (syntax.runSync(syntax.parse(body), body) as ParentNode).children

const isWhitespaceText = (node: Node) =>
  node.type === 'break' ||
  (node.type === 'text' && !(node as Node & { value: string }).value.trim())

// 截图段的图片地址, 按原文的先后。交给真实的语法阶段判, 不拿正则仿: 地址两边的空白、尖括号、
// 标题属性怎么读, 只有解析器说了算。段里出现图片之外的任何东西都返回原因
const readScreenshotUrls = (body: string): string[] | { reason: string } => {
  const urls: string[] = []
  for (const block of parseBlocks(body)) {
    if (block.type !== 'paragraph') {
      return { reason: '「游戏截图」下有图片之外的内容' }
    }
    for (const child of (block as ParentNode).children) {
      if (child.type === 'image') {
        urls.push((child as Node & { url: string }).url.trim())
      } else if (!isWhitespaceText(child)) {
        return { reason: '「游戏截图」下有图片之外的内容' }
      }
    }
  }
  for (const url of urls) {
    if (
      url.length > SCREENSHOT_URL_MAX_LENGTH ||
      !kunWebUrlSchema.safeParse(url).success
    ) {
      return { reason: `「游戏截图」下的图片地址不是 http(s) 网址: ${url}` }
    }
  }
  return urls
}

// PV 段的视频地址: 整段只能是一行站点认的 kun-video。没填地址 (或整段是空的) 返回空串
const readPvSrc = (body: string): string | { reason: string } => {
  const blocks = parseBlocks(body)
  if (blocks.length === 0) {
    return ''
  }
  if (blocks.length > 1) {
    return { reason: '「PV鉴赏」下不止一行内容' }
  }
  const attrs = readKunDirective(blocks[0], 'kun-video')
  return attrs
    ? attrs.src.trim()
    : { reason: '「PV鉴赏」下的那一行不是 kun-video 短代码' }
}

export interface IntroSectionsRow {
  introduction: string
  pvLink: string | null
}

export type IntroSectionsEvent =
  // 截图段里的图片搬成了截图行
  | { type: 'screenshots'; count: number }
  // 截图段是空的: 只删段
  | { type: 'noScreenshots' }
  // 视频地址存进 pv_link
  | { type: 'pv'; link: string }
  // 条目已经有 pv_link (kept), 简介里的这一条不保存
  | { type: 'pvKept'; link: string; kept: string }
  // PV 段没填地址: 只删段
  | { type: 'pvEmpty' }
  // 填了, 但存不进 pv_link (不是 http(s) 网址, 或超过列宽): 不保存
  | { type: 'pvInvalid'; link: string }

export type IntroSectionsPlan =
  // 没有这三个标题 (正文里只是提到这几个词): 不用动
  | { kind: 'untouched' }
  // 整条不动, 进报告
  | { kind: 'unrecognized'; reason: string }
  | {
      kind: 'migrate'
      // 拆完之后的简介
      introduction: string
      // 被删掉的各段原文 (开头的「游戏介绍」标题行不算)
      removed: string[]
      // 要建的截图行, 按原文的先后
      screenshots: string[]
      // 要写进 pv_link 的值; 不写时是 undefined
      pvLink?: string
      events: IntroSectionsEvent[]
      shortIntroduction: boolean
      // 拆完之后简介里还有这三个二级标题之一 (写在正文中间的第二个「游戏介绍」之类)
      headingLeft: boolean
    }

export const planIntroSections = (row: IntroSectionsRow): IntroSectionsPlan => {
  const source = row.introduction
  const lines = splitLines(source)

  // 开头 (前面只有空行) 的「## 游戏介绍」是模块的标题, 删掉这一行。写在别处的是正文的一部分, 留着
  const firstContent = lines.findIndex((line) => !BLANK_LINE.test(line.text))
  const leadingHeading =
    firstContent !== -1 && INTRO_HEADING.test(lines[firstContent].text)
      ? lines[firstContent]
      : null

  const sections: Section[] = []
  for (let index = 0; index < lines.length; index++) {
    const kind = SCREENSHOT_HEADING.test(lines[index].text)
      ? 'screenshot'
      : PV_HEADING.test(lines[index].text)
        ? 'pv'
        : null
    if (!kind) {
      continue
    }
    let next = index + 1
    while (next < lines.length && !ATX_HEADING.test(lines[next].text)) {
      next++
    }
    const end = next < lines.length ? lines[next].start : source.length
    const bodyStart =
      index + 1 < lines.length ? lines[index + 1].start : source.length
    sections.push({
      kind,
      start: lines[index].start,
      end,
      body: source.slice(Math.min(bodyStart, end), end)
    })
    index = next - 1
  }

  if (!leadingHeading && sections.length === 0) {
    return { kind: 'untouched' }
  }

  const screenshots: string[] = []
  const events: IntroSectionsEvent[] = []
  let pvLink: string | undefined
  // 后面的 PV 段看得到前面的段存进来的值: 先到者得
  let heldPvLink = row.pvLink?.trim() || null

  for (const section of sections) {
    // 有一段认不出就整条不动: 只删认得出的那几段, 留下的半截更难收拾
    if (section.kind === 'screenshot') {
      const urls = readScreenshotUrls(section.body)
      if (!Array.isArray(urls)) {
        return { kind: 'unrecognized', reason: urls.reason }
      }
      screenshots.push(...urls)
      events.push(
        urls.length
          ? { type: 'screenshots', count: urls.length }
          : { type: 'noScreenshots' }
      )
      continue
    }

    const src = readPvSrc(section.body)
    if (typeof src !== 'string') {
      return { kind: 'unrecognized', reason: src.reason }
    }
    if (!src) {
      events.push({ type: 'pvEmpty' })
    } else if (heldPvLink !== null) {
      // 与已存的相同就是重复写了一遍, 不用记
      if (heldPvLink !== src) {
        events.push({ type: 'pvKept', link: src, kept: heldPvLink })
      }
    } else if (!pvLinkSchema.safeParse(src).success) {
      // 「存不存得进 pv_link」与编辑表单用同一条规则
      events.push({ type: 'pvInvalid', link: src })
    } else {
      heldPvLink = src
      pvLink = src
      events.push({ type: 'pv', link: src })
    }
  }

  if (screenshots.length > GAME_SCREENSHOT_LIMIT) {
    return {
      kind: 'unrecognized',
      reason: `截图有 ${screenshots.length} 张, 超过一个游戏 ${GAME_SCREENSHOT_LIMIT} 张的上限`
    }
  }

  // 从后往前删, 前面的偏移不受影响
  let introduction = source
  for (const section of [...sections].reverse()) {
    introduction =
      introduction.slice(0, section.start) + introduction.slice(section.end)
  }
  if (leadingHeading) {
    // 标题行在所有段之前, 上面的删除没有挪动它
    const afterHeading =
      firstContent + 1 < lines.length
        ? lines[firstContent + 1].start
        : source.length
    introduction =
      introduction.slice(0, leadingHeading.start) +
      introduction.slice(Math.min(afterHeading, introduction.length))
  }
  introduction = introduction.trim()

  return {
    kind: 'migrate',
    introduction,
    removed: sections.map((section) =>
      source.slice(section.start, section.end)
    ),
    screenshots,
    ...(pvLink === undefined ? {} : { pvLink }),
    events,
    shortIntroduction: introduction.length < INTRODUCTION_MIN_LENGTH,
    headingLeft: splitLines(introduction).some(
      (line) =>
        INTRO_HEADING.test(line.text) ||
        SCREENSHOT_HEADING.test(line.text) ||
        PV_HEADING.test(line.text)
    )
  }
}
