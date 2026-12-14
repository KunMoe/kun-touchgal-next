// posts/ 下文章的唯一索引。遍历目录、校验 frontmatter、定 slug / 链接 / 日期 / 排序都只在这里,
// 列表与上一篇 / 下一篇 (getPosts.ts)、侧栏树 (directoryTree.ts)、首页置顶轮播
// (components/home/carousel/mdx.ts)、站点地图都从它派生, 不各自遍历 posts/。
//
// 用到 fs, 只在服务端与构建期运行: 客户端的值导入由 __tests__/client-bundle-boundary.test.ts 拦
import fs from 'fs'
import path from 'path'
import matter from 'gray-matter'
import * as z from 'zod'
import { kunIsDev } from '~/config/env.public'
import { toKunIsoDate } from '~/utils/isoDate'
import { markdownToText } from '~/utils/markdownToText'

const POST_EXTENSION = '.mdx'

// 固定的根: next dev、构建与测试的 cwd 是仓库根, standalone 的 server.js 启动时 chdir 到自己所在的
// 目录 (发布目录)。写成 cwd 下的固定子目录, Turbopack 的文件追踪就只收 posts/, 不必再标
// turbopackIgnore; next.config.ts 的 outputFileTracingIncludes 另有一条显式的 posts/**/*.mdx,
// 发布里有没有它由 scripts/release/verify.ts 断言
const KUN_POSTS_ROOT = path.join(process.cwd(), 'posts')

const CALENDAR_DAY = /^(\d{4})-(\d{1,2})-(\d{1,2})$/
const DAY_MS = 24 * 60 * 60 * 1000

// frontmatter 的 date 是日历日, 不带时刻。YAML 把补零的写法 (2026-05-11) 解析成 UTC 0 点的 Date,
// 不补零的 (2025-2-6) 留成字符串; 两种都归一成那一天 UTC 0 点, 与构建机的时区无关
// (formatDate 按 UTC+8 显示, 日历日不变)。不落在 UTC 0 点的时刻不收: YAML 把没写时区的时刻当 UTC,
// 作者想的多半是本地时间, 落到哪一天说不准。
// 已知限制: Date 到这里时已经是 YAML 解析过的值, 补零却不存在的日子 (2025-02-30) 被它进位成了另一天,
// 这一种认不出来
const toCalendarDayTime = (value: Date | string): number | null => {
  if (value instanceof Date) {
    const time = value.getTime()
    return time % DAY_MS === 0 ? time : null
  }

  const match = CALENDAR_DAY.exec(value)
  if (!match) {
    return null
  }
  const [year, month, day] = match.slice(1).map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  // Date.UTC 把 2025-2-30 进位成 3 月 2 日: 进位过的不是写下的那一天
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? date.getTime()
    : null
}

// strict: 键名写错 (pinned: true) 时带默认值的字段会悄悄取默认值, 要在构建时报出来
export const kunPostFrontmatterSchema = z.strictObject({
  title: z.string().min(1),
  banner: z.string().min(1),
  // 这两项不写与留空 (YAML 的 null) 一样, 取默认值
  description: z
    .string()
    .nullish()
    .transform((value) => value ?? ''),
  date: z.union([z.date(), z.string()]).transform((value, ctx) => {
    const time = toCalendarDayTime(value)
    if (time === null) {
      ctx.issues.push({
        code: 'custom',
        message: 'date 只收日历日 (YYYY-M-D), 不带时刻',
        input: value
      })
      return z.NEVER
    }
    return toKunIsoDate(new Date(time))
  }),
  pin: z
    .boolean()
    .nullish()
    .transform((value) => value ?? false),
  authorUid: z.number().int(),
  authorName: z.string(),
  authorAvatar: z.string(),
  authorHomepage: z.string()
})

export type KunPostFrontmatter = z.output<typeof kunPostFrontmatterSchema>

export interface KunPostFile {
  // 相对 posts/ 的路径, 以 / 分隔: 'notice/common.mdx'
  relative: string
  source: string
}

export interface KunPostEntry {
  // 相对 posts/ 的路径去掉扩展名: 'notice/common'。文章的身份, 也是它在 /doc 下的路径
  slug: string
  // slug 去掉最后一段: 'notice'; 直接放在 posts/ 下的文章是 ''
  directory: string
  href: `/doc/${string}`
  frontmatter: KunPostFrontmatter
  textCount: number
}

// 传 options (空的也算) 是为了绕开 gray-matter 的模块级缓存: 它在解析之前就按源文本记下一个还没解析的
// 对象, YAML 写坏时第一次抛错, 同一份源第二次却拿到 data 为空的那个对象。dev 下每个请求都重读,
// 刷新之后报出来的就成了「缺 title」
const parseMatter = (source: string) => matter(source, {})

const parseFrontmatter = ({ relative, source }: KunPostFile) => {
  let data: unknown
  try {
    data = parseMatter(source).data
  } catch (error) {
    throw new Error(
      `posts/${relative} 的 frontmatter 解析失败: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    )
  }

  const parsed = kunPostFrontmatterSchema.safeParse(data)
  if (!parsed.success) {
    throw new Error(
      `posts/${relative} 的 frontmatter 不合规:\n${z.prettifyError(parsed.error)}`
    )
  }
  return parsed.data
}

// 全序: 日期新的在前, 同一天按 slug 升序。两个键 (ISO 串与 slug) 都按码元比, 不随 locale 变
const compareKunPosts = (a: KunPostEntry, b: KunPostEntry) => {
  if (a.frontmatter.date !== b.frontmatter.date) {
    return a.frontmatter.date < b.frontmatter.date ? 1 : -1
  }
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0
}

// 不碰文件系统: 内容不合规就抛错 (带文件路径)。/doc 的 generateStaticParams 在构建期经
// loadKunPostIndex 走到这里, 所以写坏的 frontmatter 是构建失败, 不会带到线上
export const buildKunPostIndex = (
  files: readonly KunPostFile[]
): KunPostEntry[] =>
  files
    .map((file): KunPostEntry => {
      const slug = file.relative.slice(0, -POST_EXTENSION.length)
      return {
        slug,
        directory: slug.slice(0, Math.max(slug.lastIndexOf('/'), 0)),
        href: `/doc/${slug}`,
        frontmatter: parseFrontmatter(file),
        // 沿用原来的估算: 整个文件 (含 frontmatter) 的近似字数减 300
        textCount: markdownToText(file.source).length - 300
      }
    })
    .sort(compareKunPosts)

// 递归, 只认 .mdx。发布自检 (scripts/release/verify.ts) 按同样的列法核对发布里的文章与检出逐篇相同,
// 两处的一致由它的测试核对。根写成常量而不是参数: 文件追踪靠它认出只读 posts/
const readKunPostFiles = (): KunPostFile[] =>
  fs
    .readdirSync(KUN_POSTS_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((relative) => relative.endsWith(POST_EXTENSION))
    .map((relative) => ({
      relative: relative.replace(/\\/g, '/'),
      source: fs.readFileSync(path.join(KUN_POSTS_ROOT, relative), 'utf8')
    }))

let memo: readonly KunPostEntry[] | null = null

export const loadKunPostIndex = (): readonly KunPostEntry[] => {
  // dev 下每次重读: 文章不在模块图里, 改了 .mdx 这个模块不会重新求值, 记住了就要重启 dev 才看得到
  if (kunIsDev()) {
    return buildKunPostIndex(readKunPostFiles())
  }

  memo ??= buildKunPostIndex(readKunPostFiles())
  return memo
}

// 正文 (去掉 frontmatter 的 MDX 源码)。不进索引: 要它的只有构建期预渲染的 /doc 页面。
// 只收索引里的条目, 所以读到的一定是 posts/ 下的文章
export const readKunPostContent = (entry: KunPostEntry) =>
  parseMatter(
    fs.readFileSync(
      path.join(KUN_POSTS_ROOT, `${entry.slug}${POST_EXTENSION}`),
      'utf8'
    )
  ).content
