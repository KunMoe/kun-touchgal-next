import { canonicalizeGalgameDateQuery } from '~/server/galgame/galgameQuery'
import { GALGAME_STOP_WORD, GALGAME_STOP_WORDS } from './settings'
import { quoteKanaRuns, toSearchText } from './text'
import type { GalgameSortField, GalgameSortOrder } from '~/utils/galgameFilter'

// 将 zod 校验后的筛选参数翻译为 Meilisearch filter 表达式。
// 纯函数，语义逐项对照 server/galgame/galgameQuery.ts 的 Prisma 实现

// 外部 ID 精确直查命中结果：vndb 走 vndbId OR vndbRelationId，dlsite 走 dlsiteCode
export interface ExactIdMatch {
  kind: 'vndb' | 'dlsite'
  value: string
}

export interface GalgameSearchFilterParams {
  selectedType?: string
  selectedLanguage?: string
  selectedPlatform?: string
  years?: string[]
  months?: string[]
  // 仅传入需要生效的值：/api/galgame 恒生效，其余端点仅 rating 排序时生效
  minRatingCount?: number
  contentLimit?: string | null
  blockedTagIds?: number[]
  tagId?: number
  companyId?: number
  // 每组是一条 AND 条件，组内 id 为 OR（对应无 id 建议项按名称解析出的集合）
  includeTagIdGroups?: number[][]
  excludeTagIds?: number[]
  includeCompanyIdGroups?: number[][]
  excludeCompanyIds?: number[]
  // 命中外部 ID 精确直查时的匹配结果，替代全文匹配（见 matchExactIdQuery）
  exactId?: ExactIdMatch
  // 按读音重查（见 pinyin.ts）：每个键一条 AND 条件，作品名的读音键里要有它；inAlias 对应检索
  // 选项的「别名」，打开时别名的读音键里有它也算
  phonetic?: { keys: string[]; inAlias: boolean }
}

const quote = (value: string) =>
  `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

const inStringClause = (field: string, values: readonly string[]) =>
  `${field} IN [${values.map(quote).join(', ')}]`

const inNumberClause = (field: string, values: number[]) =>
  `${field} IN [${[...values].sort((a, b) => a - b).join(', ')}]`

// 与 buildGalgameDateFilter 同读 canonicalizeGalgameDateQuery 的规范形：
// future/unknown 不受月份约束，实际年份在月份非 all 时按 年 × 月 组合过滤
export const buildReleasedFilter = (
  years: string[],
  months: string[]
): string => {
  const query = canonicalizeGalgameDateQuery(years, months)
  if (query.kind === 'any') {
    return ''
  }

  // 规范形为 filtered 时 special 与 exact 至少一个非空, clauses 不会为空
  const clauses: string[] = []
  if (query.special.length > 0) {
    clauses.push(inStringClause('releasedYear', query.special))
  }
  if (query.exact.length > 0) {
    const yearClause = inStringClause('releasedYear', query.exact)
    if (query.months === 'all') {
      clauses.push(yearClause)
    } else {
      clauses.push(
        `(${yearClause} AND ${inStringClause('releasedMonth', query.months)})`
      )
    }
  }

  return clauses.length === 1 ? clauses[0] : `(${clauses.join(' OR ')})`
}

// 返回 null 表示条件不可能命中（include 组解析为空集），调用方直接返回空结果
export const buildGalgameSearchFilter = (
  params: GalgameSearchFilterParams
): string | null => {
  const clauses: string[] = []

  if (params.exactId) {
    const { kind, value } = params.exactId
    clauses.push(
      kind === 'vndb'
        ? `(vndbId = ${quote(value)} OR vndbRelationId = ${quote(value)})`
        : `dlsiteCode = ${quote(value)}`
    )
  }

  for (const key of params.phonetic?.keys ?? []) {
    clauses.push(
      params.phonetic?.inAlias
        ? `(namePinyin = ${quote(key)} OR aliasPinyin = ${quote(key)})`
        : `namePinyin = ${quote(key)}`
    )
  }

  if (params.selectedType && params.selectedType !== 'all') {
    clauses.push(`type = ${quote(params.selectedType)}`)
  }
  if (params.selectedLanguage && params.selectedLanguage !== 'all') {
    clauses.push(`language = ${quote(params.selectedLanguage)}`)
  }
  if (params.selectedPlatform && params.selectedPlatform !== 'all') {
    clauses.push(`platform = ${quote(params.selectedPlatform)}`)
  }

  const releasedClause = buildReleasedFilter(
    params.years ?? ['all'],
    params.months ?? ['all']
  )
  if (releasedClause) {
    clauses.push(releasedClause)
  }

  if (params.minRatingCount && params.minRatingCount > 0) {
    clauses.push(`ratingCount >= ${params.minRatingCount}`)
  }

  // 内容分级由服务端强制拼入，绝不信任前端传参
  if (params.contentLimit) {
    clauses.push(`contentLimit = ${quote(params.contentLimit)}`)
  }
  if (params.blockedTagIds && params.blockedTagIds.length > 0) {
    clauses.push(`NOT ${inNumberClause('tagIds', params.blockedTagIds)}`)
  }

  if (params.tagId) {
    clauses.push(`tagIds = ${params.tagId}`)
  }
  if (params.companyId) {
    clauses.push(`companyIds = ${params.companyId}`)
  }

  for (const group of params.includeTagIdGroups ?? []) {
    if (group.length === 0) {
      return null
    }
    clauses.push(
      group.length === 1
        ? `tagIds = ${group[0]}`
        : inNumberClause('tagIds', group)
    )
  }
  for (const group of params.includeCompanyIdGroups ?? []) {
    if (group.length === 0) {
      return null
    }
    clauses.push(
      group.length === 1
        ? `companyIds = ${group[0]}`
        : inNumberClause('companyIds', group)
    )
  }

  if (params.excludeTagIds && params.excludeTagIds.length > 0) {
    clauses.push(`NOT ${inNumberClause('tagIds', params.excludeTagIds)}`)
  }
  if (params.excludeCompanyIds && params.excludeCompanyIds.length > 0) {
    clauses.push(
      `NOT ${inNumberClause('companyIds', params.excludeCompanyIds)}`
    )
  }

  return clauses.join(' AND ')
}

// 排序字段映射，语义对照 buildGalgameOrderBy
const SORT_FIELD_MAP: Record<GalgameSortField, string> = {
  created: 'created',
  resource_update_time: 'resourceUpdateTime',
  view: 'view',
  download: 'download',
  favorite: 'favoriteCount',
  rating: 'weightedRating',
  released: 'releasedSort'
}

// 「评分」多带一个次要键 avgRating：weightedRating 是新加的字段，带着它的那一版上线之后，已有的
// 文档要等第一轮计数刷新 (至多 30 分钟) 才有它。引擎把没有这个字段的文档都排在末尾、彼此不分
// 先后，只剩 id 兜底就成了按 id 排；有次要键，这段时间照旧按平均分排。刷过一轮之后它只影响
// 加权分恰好相等的几部 (basic 引擎对它们直接按 id 排)，下一版起可以删掉
const SORT_FALLBACK_MAP: Partial<Record<GalgameSortField, string>> = {
  rating: 'avgRating'
}

// id 恒作末位稳定 tiebreaker：并列值的相对顺序否则取决于索引内部序，
// 全量重建前后可能翻动，导致翻页重复/漏条
export const buildGalgameSearchSort = (
  sortField: GalgameSortField,
  sortOrder: GalgameSortOrder
): string[] => {
  const field = SORT_FIELD_MAP[sortField]
  if (!field) {
    return []
  }
  const fallback = SORT_FALLBACK_MAP[sortField]
  return [
    `${field}:${sortOrder}`,
    ...(fallback ? [`${fallback}:${sortOrder}`] : []),
    'id:desc'
  ]
}

interface GalgameSearchOption {
  searchInIntroduction: boolean
  searchInAlias: boolean
  searchInTag: boolean
}

// 对应 basic 引擎的"按选项搜索"：name 与外部 ID 恒被搜索；
// company 为有意的召回增强（basic 引擎的关键词不搜会社名）
export const buildAttributesToSearchOn = (
  searchOption: GalgameSearchOption
): string[] => [
  'name',
  'vndbId',
  'vndbRelationId',
  'dlsiteCode',
  'company',
  ...(searchOption.searchInAlias ? ['alias'] : []),
  ...(searchOption.searchInTag ? ['tag'] : []),
  ...(searchOption.searchInIntroduction ? ['introduction'] : [])
]

const searchSegmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' })

// Meilisearch 的 CJK 分词不会稳定地把配置的单字停用词从复合查询中移除：
// 例如「魔女的」仍按低相关候选打分，随后被 rankingScoreThreshold 全部剔除。
// 查询侧按词边界移除相同停用词；Intl.Segmenter 可保留「的确」等非独立词。
const normalizeIncludedStopWords = (keyword: string) => {
  if (!GALGAME_STOP_WORDS.some((word) => keyword.includes(word))) {
    return keyword
  }

  let normalized = ''
  for (const { segment } of searchSegmenter.segment(keyword)) {
    normalized += GALGAME_STOP_WORD[segment] === true ? ' ' : segment
  }

  return normalized.replace(/\s+/g, ' ').trim()
}

// 排除关键词整个写成负向 phrase（-"..."）：排除的是这串字连着出现，不是其中每个词
const formatNegativeKeyword = (keyword: string) => {
  const text = toSearchText(keyword)
  return text ? `-"${text}"` : ''
}

// 输入里的 " 与词首的 - 不会漏进查询语法 (不成对的引号会吞掉后面的词，"ATRI -My Dear Moments-"
// 的 - 会把包含翻转成排除)：toSearchText 已把符号都换成空格，q 里的引号与 - 只由这里写出
export const buildSearchQuery = (
  includedKeywords: string[],
  excludedKeywords: string[]
): string => {
  const searchTexts = includedKeywords
    .map((keyword) => quoteKanaRuns(toSearchText(keyword)))
    .filter(Boolean)
  const withoutStopWords = searchTexts
    .map(normalizeIncludedStopWords)
    .filter(Boolean)

  // 纯停用词仍保留原查询，避免 q 变为空字符串后退化为「浏览全部」。
  const includes = withoutStopWords.length > 0 ? withoutStopWords : searchTexts

  // 排除在前：引擎数满 10 个包含词就不再往后读，排在后面的排除词会被丢掉；排除词自己不占名额
  return [...excludedKeywords.map(formatNegativeKeyword), ...includes]
    .filter(Boolean)
    .join(' ')
}

// 唯一 include 关键词且形如外部 ID、无 exclude 关键词 → 视为精确直查。
// 全文匹配这些 ID 会前缀渗漏（v1965 命中 v19650/v19658）且依赖分词，精确 filter 唯一确定。
// 归一化对齐入库约定：vndb 系小写、dlsite 大写（Meilisearch filter 本就大小写不敏感，此处仅为一致）
export const matchExactIdQuery = (
  included: string[],
  excluded: string[]
): ExactIdMatch | null => {
  if (excluded.length > 0 || included.length !== 1) {
    return null
  }
  const keyword = included[0].trim()
  if (/^v\d+$/i.test(keyword)) {
    return { kind: 'vndb', value: keyword.toLowerCase() }
  }
  // 与 DLSiteInput 的入库校验一致：仅 RJ / VJ 前缀
  if (/^(?:RJ|VJ)\d+$/i.test(keyword)) {
    return { kind: 'dlsite', value: keyword.toUpperCase() }
  }
  return null
}
