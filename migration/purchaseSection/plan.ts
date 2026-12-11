import { INT4_MAX } from '~/constants/db-limits'
import { readKunDirective } from '~/utils/markdown/kunDialect'
import { createKunSyntaxProcessor } from '~/utils/markdown/kunSyntax'
import { normalizeExternalId } from '~/utils/normalizeExternalId'
import { officialLinkSchema } from '~/validations/edit'
import type { Node } from 'unist'

// 一次性迁移「支持正版」段的规划器: 只算, 不碰库。命令行入口 (migrate.ts) 把条目逐条交给它,
// 拿到「简介删成什么样、三列各写什么、要记下哪些事」再去执行。
//
// 「支持正版」段是发布者沿用的站外惯例, 不是本站的模板: 简介里一个二级标题, 下面一行 kun-link
// 短代码。认段从严: 标题下只能有一行内容, 而且得是站点自己认的 kun-link (或更早的 {% link %}
// 空模板); 认不出的整条不动、进报告, 由人来看。删段按原文偏移删, 段外的文字逐字节保留 (只去掉
// 全文末尾的空白) —— 不经 markdown 序列化, 否则一万多条简介的写法会被顺带统一

// 候选条目的查询条件与「删完还提到它」的判据共用这一个词
export const PURCHASE_SECTION_MARKER = '支持正版'

// 与 validations/edit.ts 里简介的下限一致: 删段之后短于它的条目, 下次编辑要先补简介才存得进去
const INTRODUCTION_MIN_LENGTH = 10

// 行首至多 3 个空格仍是标题 (CommonMark); 行尾的空格不算内容
const PURCHASE_HEADING = /^ {0,3}##[ \t]+支持正版[ \t]*$/
const ATX_HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/
const BLANK_LINE = /^[ \t]*$/
// 投稿模板更早的写法, 只认地址那一格空着的: 库里仅有的两条都是这样。填了地址的没见过, 不猜它的
// 格式, 归到认不出
const LEGACY_EMPTY_LINK = /^\{%\s*link\s[^%]*,\s*%\}$/

// 没写协议头却以域名开头的地址 (akabeesoft2.com/…、store.steampowered.com/app/…)
const HOST_LIKE = /^[a-z\d][a-z\d-]*(?:\.[a-z\d-]+)*\.[a-z]{2,}(?:[/?#:]|$)/i

const DLSITE_HOSTS: ReadonlySet<string> = new Set([
  'www.dlsite.com',
  'dlsite.com'
])
// 商品页与预告页: /<楼层>/work|announce/=/product_id/<编号>.html, 后面可以再跟一个斜杠
const DLSITE_PRODUCT_PATH =
  /\/(?:work|announce)\/=\/product_id\/((?:RJ|VJ)\d{1,18})(?:\.html)?\/?$/i
// 推广链接: /<楼层>/dlaf/=/[t/s/]link/work/aid/<推广 ID>/id/<编号>.html
const DLSITE_AFFILIATE_PATH =
  /\/dlaf\/=\/(?:[^/]+\/)*id\/((?:RJ|VJ)\d{1,18})\.html\/?$/i

// 用 Map 不用对象字面量: 主机名来自用户输入, 不能命中原型上的属性
const STEAM_APP_PATHS: ReadonlyMap<string, RegExp> = new Map([
  ['store.steampowered.com', /^\/(?:agecheck\/)?app\/(\d{1,10})(?:\/|$)/],
  ['steamcommunity.com', /^\/app\/(\d{1,10})(?:\/|$)/]
])

export type PurchaseStore = 'dlsite' | 'steam'

export type PurchaseLink =
  // 地址没填
  | { kind: 'none' }
  | { kind: 'dlsite'; code: string }
  | { kind: 'steam'; id: number }
  // DLsite / Steam 商品页之外、存得进 official_link 的网址。url 是要存的值 (补过协议头)。
  // onStore: 地址在 DLsite / Steam 上, 却不是认得的商品页 (BJ 编号、社团页、bundle)。记录文件把
  // 它们单列出来给人过目: 认漏了的商品页写法也会落在这里
  | { kind: 'official'; url: string; onStore?: PurchaseStore }
  // 填了, 但不是网址
  | { kind: 'invalid' }

export const classifyPurchaseLink = (href: string): PurchaseLink => {
  const written = href.trim()
  if (!written) {
    return { kind: 'none' }
  }
  const candidate =
    !/^https?:\/\//i.test(written) && HOST_LIKE.test(written)
      ? `https://${written}`
      : written
  // 「是不是存得进 official_link 的网址」与编辑表单用同一条规则
  const parsed = officialLinkSchema.safeParse(candidate)
  if (!parsed.success) {
    return { kind: 'invalid' }
  }
  const url = new URL(parsed.data)

  if (DLSITE_HOSTS.has(url.hostname)) {
    const code = (DLSITE_PRODUCT_PATH.exec(url.pathname) ??
      DLSITE_AFFILIATE_PATH.exec(url.pathname))?.[1]
    return code
      ? { kind: 'dlsite', code: normalizeExternalId('dlsite', code) }
      : { kind: 'official', url: parsed.data, onStore: 'dlsite' }
  }

  const steamAppPath = STEAM_APP_PATHS.get(url.hostname)
  if (steamAppPath) {
    const id = Number(steamAppPath.exec(url.pathname)?.[1])
    // steam_id 是 int4 列: 越界的不当编号, 落到官方链接
    return id > 0 && id <= INT4_MAX
      ? { kind: 'steam', id }
      : { kind: 'official', url: parsed.data, onStore: 'steam' }
  }

  // ci-en、getchu、各会社官网: 条目上没有对应的列, 整条地址存下来
  return { kind: 'official', url: parsed.data }
}

// edit: 地址没填的 kun-link 也保留成节点。那是没填完的投稿模板, 段照样要删
const syntax = createKunSyntaxProcessor('edit').freeze()

// 这一行是不是站点认的 kun-link: 是就返回它的地址 (没填为空串), 不是返回 null。
// 交给真实的语法阶段判, 不拿正则仿: 属性里的引号、转义与字符引用怎么读, 只有解析器说了算
const readKunLinkHref = (line: string) => {
  const tree = syntax.runSync(syntax.parse(line), line) as Node & {
    children?: Node[]
  }
  const children = tree.children ?? []
  return children.length === 1
    ? (readKunDirective(children[0], 'kun-link')?.href ?? null)
    : null
}

interface PurchaseSection {
  // 原文里的偏移: 从标题行的行首到下一个标题的行首 (或文末)
  start: number
  end: number
  // 标题下的非空行
  content: string[]
}

const findPurchaseSections = (source: string) => {
  const lines: { start: number; text: string }[] = []
  let start = 0
  while (start <= source.length) {
    const newline = source.indexOf('\n', start)
    const stop = newline === -1 ? source.length : newline
    lines.push({ start, text: source.slice(start, stop).replace(/\r$/, '') })
    start = stop + 1
  }

  const sections: PurchaseSection[] = []
  for (let index = 0; index < lines.length; index++) {
    if (!PURCHASE_HEADING.test(lines[index].text)) {
      continue
    }
    let next = index + 1
    while (next < lines.length && !ATX_HEADING.test(lines[next].text)) {
      next++
    }
    sections.push({
      start: lines[index].start,
      end: next < lines.length ? lines[next].start : source.length,
      content: lines
        .slice(index + 1, next)
        .map((line) => line.text)
        .filter((text) => !BLANK_LINE.test(text))
    })
  }
  return sections
}

type SectionHref = { href: string } | { reason: string }

const readSectionHref = (section: PurchaseSection): SectionHref => {
  if (section.content.length === 0) {
    return { reason: '标题下没有内容' }
  }
  if (section.content.length > 1) {
    return { reason: '标题下不止一行内容' }
  }
  const [line] = section.content
  if (LEGACY_EMPTY_LINK.test(line.trim())) {
    return { href: '' }
  }
  const href = readKunLinkHref(line)
  return href === null
    ? { reason: '标题下的那一行不是 kun-link 短代码' }
    : { href }
}

export interface PurchaseRow {
  introduction: string
  dlsiteCode: string | null
  steamId: number | null
  officialLink: string | null
}

// 这个编号现在挂在哪个条目上 (条目 id); 没有条目持有它返回 undefined。
// dlsite_code 与 steam_id 各有唯一索引, 被别的条目持有的编号填不进来
export interface PurchaseClaims {
  dlsite: (code: string) => number | undefined
  steam: (id: number) => number | undefined
}

// 占用表: 开始时登记全部条目已有的编号, 之后每回填一条再登记一条。候选之间会抢同一个空闲编号,
// 预演与实跑都得让先到的那一条拿到, 所以两边用同一张表、同一种登记
export const createPurchaseClaimTable = () => {
  const dlsite = new Map<string, number>()
  const steam = new Map<number, number>()
  const claims: PurchaseClaims = {
    dlsite: (code) => dlsite.get(code),
    steam: (id) => steam.get(id)
  }
  const hold = (
    patchId: number,
    held: { dlsiteCode?: string | null; steamId?: number | null }
  ) => {
    const code = normalizeExternalId('dlsite', held.dlsiteCode)
    if (code) {
      dlsite.set(code, patchId)
    }
    if (typeof held.steamId === 'number') {
      steam.set(held.steamId, patchId)
    }
  }
  return { claims, hold }
}

// link 一律是短代码里写的地址 (没补协议头的原样), 记录文件里留的就是它
export type PurchaseEvent =
  // 与条目已存的编号相同
  | { type: 'same'; store: PurchaseStore }
  // 与条目已存的编号不同: 保留已存的
  | {
      type: 'different'
      store: PurchaseStore
      stored: string
      extracted: string
      link: string
    }
  // 条目没存, 编号空闲: 回填
  | { type: 'filled'; store: PurchaseStore; extracted: string; link: string }
  // 条目没存, 编号挂在别的条目上: 不保存
  | {
      type: 'occupied'
      store: PurchaseStore
      extracted: string
      link: string
      occupiedBy: number
    }
  // 存进 official_link。saved 与 link 不同即补过协议头; onStore 见 PurchaseLink
  | { type: 'official'; link: string; saved: string; onStore?: PurchaseStore }
  // 条目已经有官方链接 (kept), 多出来的这一条不保存
  | { type: 'extra'; link: string; kept: string }
  // 地址没填
  | { type: 'empty' }
  // 填了, 但不是网址: 不保存
  | { type: 'invalid'; link: string }

export interface PurchaseUpdate {
  dlsiteCode?: string
  steamId?: number
  officialLink?: string
}

export type PurchasePlan =
  // 整条不动
  | { kind: 'unrecognized'; reason: string }
  | {
      kind: 'migrate'
      // 删段之后的简介
      introduction: string
      // 被删掉的各段原文
      removed: string[]
      // 只带要写的列
      update: PurchaseUpdate
      // 每段一条, 与 removed 同序
      events: PurchaseEvent[]
      shortIntroduction: boolean
      // 删完之后简介里还提到「支持正版」(正文里的一句话、写法不同的标题)
      mentionLeft: boolean
    }

const reconcile = (
  store: PurchaseStore,
  extracted: string,
  stored: string | null,
  occupiedBy: number | undefined,
  link: string
): PurchaseEvent => {
  if (stored !== null) {
    return stored === extracted
      ? { type: 'same', store }
      : { type: 'different', store, stored, extracted, link }
  }
  return occupiedBy === undefined
    ? { type: 'filled', store, extracted, link }
    : { type: 'occupied', store, extracted, link, occupiedBy }
}

export const planPurchaseSections = (
  row: PurchaseRow,
  claims: PurchaseClaims
): PurchasePlan => {
  const sections = findPurchaseSections(row.introduction)
  if (sections.length === 0) {
    return { kind: 'unrecognized', reason: '没有「## 支持正版」标题' }
  }

  // 同一个条目有不止一段时逐段对账, 后面的段看得到前面的段填进来的值: 同类的链接先到者得
  const held = {
    dlsiteCode: normalizeExternalId('dlsite', row.dlsiteCode) || null,
    steamId: row.steamId,
    officialLink: row.officialLink?.trim() || null
  }
  const update: PurchaseUpdate = {}
  const events: PurchaseEvent[] = []

  for (const section of sections) {
    const read = readSectionHref(section)
    // 有一段认不出就整条不动: 只删认得出的那几段, 留下的半截更难收拾
    if ('reason' in read) {
      return { kind: 'unrecognized', reason: read.reason }
    }
    const link = read.href.trim()
    const target = classifyPurchaseLink(link)

    if (target.kind === 'none') {
      events.push({ type: 'empty' })
    } else if (target.kind === 'invalid') {
      events.push({ type: 'invalid', link })
    } else if (target.kind === 'dlsite') {
      const event = reconcile(
        'dlsite',
        target.code,
        held.dlsiteCode,
        claims.dlsite(target.code),
        link
      )
      if (event.type === 'filled') {
        held.dlsiteCode = target.code
        update.dlsiteCode = target.code
      }
      events.push(event)
    } else if (target.kind === 'steam') {
      const event = reconcile(
        'steam',
        String(target.id),
        held.steamId === null ? null : String(held.steamId),
        claims.steam(target.id),
        link
      )
      if (event.type === 'filled') {
        held.steamId = target.id
        update.steamId = target.id
      }
      events.push(event)
    } else {
      if (held.officialLink === null) {
        held.officialLink = target.url
        update.officialLink = target.url
      }
      events.push(
        held.officialLink === target.url
          ? {
              type: 'official',
              link,
              saved: target.url,
              onStore: target.onStore
            }
          : { type: 'extra', link, kept: held.officialLink }
      )
    }
  }

  let kept = ''
  let cursor = 0
  for (const section of sections) {
    kept += row.introduction.slice(cursor, section.start)
    cursor = section.end
  }
  const introduction = (kept + row.introduction.slice(cursor)).trimEnd()

  return {
    kind: 'migrate',
    introduction,
    removed: sections.map((section) =>
      row.introduction.slice(section.start, section.end)
    ),
    update,
    events,
    shortIntroduction: introduction.trim().length < INTRODUCTION_MIN_LENGTH,
    mentionLeft: introduction.includes(PURCHASE_SECTION_MARKER)
  }
}
