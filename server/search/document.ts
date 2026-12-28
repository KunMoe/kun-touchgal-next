import { createHash } from 'crypto'
import { kunModels, kunRequired } from '~/prisma/builder'
import { kunList } from '~/server/db/lists'
import { renderKunMarkdown } from '~/server/render/renderKunMarkdown'
import { kunExcerpt, kunHtmlToText, kunRawText } from '~/server/content/text'
import { toPinyinKeys } from './pinyin'
import { toSearchText } from './text'
import type { KunRowOf } from '~/prisma/builder'

export const SEARCH_INTRODUCTION_MAX_LENGTH = 2000

// 全量导入与增量同步共用的唯一取数投影，防止两处逻辑漂移
export const GAME_SEARCH_SELECT = kunModels.game.fragment((games) =>
  games
    .select(
      'id',
      'unique_id',
      'name',
      'banner',
      'vndb_id',
      'vndb_relation_id',
      'dlsite_code',
      'introduction',
      'released',
      'released_sort',
      'content_limit',
      'type',
      'language',
      'platform',
      'view',
      'download',
      'favorite_count',
      'resource_count',
      'comment_count',
      'created',
      'resource_update_time'
    )
    .include('alias', (alias) => alias.select('name'))
    .include('tag', (link) =>
      link
        .select('id')
        .include('tag', (tag) => kunRequired(tag.select('id', 'name')))
    )
    .include('company', (link) =>
      link
        .select('id')
        .include('company', (company) =>
          kunRequired(company.select('id', 'name', 'alias', 'parent_brand'))
        )
    )
    .include('rating_stat', (stat) =>
      stat.select('avg_overall', 'count', 'weighted')
    )
)

export type GameSearchPayload = KunRowOf<typeof GAME_SEARCH_SELECT>

export interface GalgameSearchDoc {
  id: number
  uniqueId: string
  name: string
  banner: string
  alias: string[]
  tag: string[]
  company: string[]
  introduction: string
  vndbId: string | null
  vndbRelationId: string | null
  dlsiteCode: string | null
  tagIds: number[]
  companyIds: number[]
  // 作品名与别名的读音键 (pinyin.ts), 只用来过滤: 主查询 0 条时按读音再找一次
  namePinyin: string[]
  aliasPinyin: string[]
  type: string[]
  language: string[]
  platform: string[]
  contentLimit: string
  releasedYear: string
  releasedMonth: string | null
  // 触发器维护的 YYYYMMDD 排序键，无法解析的日期为 null
  releasedSort: number | null
  created: number
  resourceUpdateTime: number
  view: number
  download: number
  favoriteCount: number
  resourceCount: number
  commentCount: number
  ratingCount: number
  avgRating: number
  // 触发器维护的加权分 (game_rating_stat.weighted), 「评分」排序用它
  weightedRating: number
  // 文档摘要 (computeSearchDocHash)，对账拿它判断索引里这份文档是否过时；不检索、不过滤、不排序
  docHash: string
}

// 计数字段：变化只影响排序 (以及 ratingCount 过滤)，不触发实时同步，由计数刷新任务
// (searchCountsRefreshTask) 按快照差量定时写入。这张表同时定计数指纹的字段与顺序、计数
// partial 文档的形状、文档摘要的剔除项
export const SEARCH_COUNT_FIELDS = [
  'view',
  'download',
  'favoriteCount',
  'resourceCount',
  'commentCount',
  'ratingCount',
  'avgRating',
  'weightedRating'
] as const satisfies readonly (keyof GalgameSearchDoc)[]

// 计数快照的 partial 文档，经 updateDocuments（PUT）定时刷入
export type GalgameSearchCountsDoc = Pick<
  GalgameSearchDoc,
  'id' | (typeof SEARCH_COUNT_FIELDS)[number]
>

const SEARCH_DOC_HASH_EXCLUDED = new Set<string>([
  ...SEARCH_COUNT_FIELDS,
  'docHash'
])

// 摘要取自构建出的文档而不是 PG 载荷：别名 / 标签 / 会社关联与改名、会社的别名与母品牌、
// 构建器自身或依赖 (remark、html-to-text) 输出的变化都会改变它，不用维护构建器版本号，
// 也不用另抄一份 PG 字段清单。计数字段由计数刷新任务单独写入，不进摘要。关联查询没有
// orderBy，数组按元素排序后再算，返回顺序变了不算过时
export const computeSearchDocHash = (
  doc: Omit<GalgameSearchDoc, 'docHash'>
) => {
  const entries = Object.entries(doc)
    .filter(([key]) => !SEARCH_DOC_HASH_EXCLUDED.has(key))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => [
      key,
      Array.isArray(value)
        ? value.map((item) => JSON.stringify(item)).sort()
        : value
    ])
  return createHash('sha1').update(JSON.stringify(entries)).digest('hex')
}

// 搜索文本是读者在作品页上看到的简介: 简介 profile 的渲染产物取显示文本, 短代码的卡片与
// 视频、图片都不进索引 (原先的私有处理器不认短代码, 原文进了索引)。不走渲染缓存: 对账一次
// 构建全部文档, 不该把每篇简介都写进 Redis。渲染不出来的 (超出体积或嵌套预算) 退回原文,
// 不把降级说明写进索引
export const markdownToSearchText = async (markdown: string) => {
  if (!markdown) {
    return ''
  }
  const result = await renderKunMarkdown('introduction', markdown, {
    cache: false
  })
  const text = result.ok ? kunHtmlToText(result.html) : kunRawText(markdown)
  // 按码点截断：按 UTF-16 码元截断会在代理对中间切开，带孤立代理的请求体被 Meilisearch
  // 判为非法 JSON，这份文档的每一次写入都会失败
  return kunExcerpt(text, SEARCH_INTRODUCTION_MAX_LENGTH)
}

// released 为字符串：'YYYY-MM-DD' | 'future' | 'unknown'；
// 无法解析的值映射为 ''，使其不命中任何年份筛选，与旧 startsWith 语义一致
export const parseReleasedDate = (released: string) => {
  if (released === 'future' || released === 'unknown') {
    return { releasedYear: released, releasedMonth: null }
  }
  const match = /^(\d{4})(?:-(\d{2}))?/.exec(released)
  if (!match) {
    return { releasedYear: '', releasedMonth: null }
  }
  return { releasedYear: match[1], releasedMonth: match[2] ?? null }
}

// 会社这一栏的检索文本: 正式名在前, 再是别名与母品牌 (建议项的解析 resolve.ts 认的也是
// 这三样)。正式名多是罗马字, 访客按俗名搜 (「柚子社」「型月」), 只写正式名时这些词是 0 条。
// 规整之后相同的 (全角与半角两种写法、几家会社共用的母品牌) 只留一份, 变空的 (只有符号)
// 不要。改这里读的列, PUT /api/company 的入队判断 (searchTextChanged) 要跟着改
const toCompanySearchTexts = (
  companies: readonly GameSearchPayload['company'][number]['company'][]
): string[] => [
  ...new Set(
    [
      ...companies.map((company) => company.name),
      ...companies.flatMap((company) => kunList(company.alias)),
      ...companies.flatMap((company) => kunList(company.parent_brand))
    ]
      .map(toSearchText)
      .filter(Boolean)
  )
]

export const gameToSearchDoc = async (
  game: GameSearchPayload
): Promise<GalgameSearchDoc> => {
  const { releasedYear, releasedMonth } = parseReleasedDate(game.released)
  // 被检索的文本字段都要过 toSearchText: 查询词是照它规整过的, 漏掉的字段搜不到假名
  const doc: Omit<GalgameSearchDoc, 'docHash'> = {
    id: game.id,
    uniqueId: game.unique_id,
    name: toSearchText(game.name),
    banner: game.banner,
    alias: game.alias.map((a) => toSearchText(a.name)),
    tag: game.tag.map((t) => toSearchText(t.tag.name)),
    company: toCompanySearchTexts(game.company.map((c) => c.company)),
    introduction: toSearchText(await markdownToSearchText(game.introduction)),
    vndbId: game.vndb_id,
    vndbRelationId: game.vndb_relation_id,
    dlsiteCode: game.dlsite_code,
    tagIds: game.tag.map((t) => t.tag.id),
    companyIds: game.company.map((c) => c.company.id),
    // 读音键取原文: 它有自己的规整, 过了 toSearchText 的假名被逐字隔开, 分不出哪一段是日文
    namePinyin: toPinyinKeys([game.name]),
    aliasPinyin: toPinyinKeys(game.alias.map((a) => a.name)),
    type: kunList(game.type),
    language: kunList(game.language),
    platform: kunList(game.platform),
    contentLimit: game.content_limit,
    releasedYear,
    releasedMonth,
    releasedSort: game.released_sort,
    created: Math.floor(game.created.getTime() / 1000),
    resourceUpdateTime: Math.floor(game.resource_update_time.getTime() / 1000),
    view: game.view,
    download: game.download,
    favoriteCount: game.favorite_count,
    resourceCount: game.resource_count,
    commentCount: game.comment_count,
    ratingCount: game.rating_stat?.count ?? 0,
    avgRating: game.rating_stat?.avg_overall ?? 0,
    weightedRating: game.rating_stat?.weighted ?? 0
  }
  return { ...doc, docHash: computeSearchDocHash(doc) }
}
