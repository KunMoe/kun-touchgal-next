import { isWellFormedText } from '~/utils/text/unicode'
import type { GalgameSearchEngine } from '~/types/api/search'

// 作品列表排序字段的唯一来源: 数组顺序即排序下拉的顺序; 校验 schema、下拉文案、
// Meilisearch 与 Prisma 的排序映射都从它派生, 新增字段时漏改哪一处都过不了类型检查或测试。
// 每个字段怎么排 (Prisma 分支、索引的可排序属性与文档字段) 仍要逐个手写
export const GALGAME_SORT_FIELDS = [
  'resource_update_time',
  'created',
  'released',
  'rating',
  'view',
  'download',
  'favorite'
] as const
export type GalgameSortField = (typeof GALGAME_SORT_FIELDS)[number]

// 关键词搜索 (/search) 自己的取值表: 比上面多一项「相关度」, 也是它的默认值。不加进共用的那张表,
// 作品列表、标签页与会社页没有关键词, 没有相关度可比
export const GALGAME_SEARCH_SORT_FIELDS = [
  'relevance',
  ...GALGAME_SORT_FIELDS
] as const
export type GalgameSearchSortField = (typeof GALGAME_SEARCH_SORT_FIELDS)[number]

export const GALGAME_SORT_ORDERS = ['asc', 'desc'] as const
export type GalgameSortOrder = (typeof GALGAME_SORT_ORDERS)[number]

export const GALGAME_SORT_FIELD_LABEL: Record<GalgameSearchSortField, string> =
  {
    relevance: '相关度',
    resource_update_time: '资源更新时间',
    created: '游戏创建时间',
    released: '发售时间',
    rating: '评分',
    view: '浏览量',
    download: '下载量',
    favorite: '收藏量'
  }

// 排序菜单里跟在名称后面的说明, 只写光看名称会误解的。「评分」按加权分排
// (game_rating_stat.weighted), 卡片显示的是平均分: 不写明的话, 9.5 分排在 9.1 分后面像是排错了。
// 「相关度」在只选了标签或会社时没有可比的东西, 服务端换成更新时间 (server/galgame/search.ts)
export const GALGAME_SORT_FIELD_HINT: Partial<
  Record<GalgameSearchSortField, string>
> = {
  relevance: '没有关键词时按更新时间',
  rating: '计入评分人数'
}

export const DEFAULT_GALGAME_SORT_FIELD: GalgameSortField =
  'resource_update_time'
export const DEFAULT_GALGAME_SORT_ORDER: GalgameSortOrder = 'desc'
export const DEFAULT_GALGAME_SEARCH_SORT_FIELD: GalgameSearchSortField =
  'relevance'
export const DEFAULT_GALGAME_FILTER_VALUE = 'all'
export const DEFAULT_GALGAME_FILTER_SELECTION = ['all']
export const DEFAULT_GALGAME_YEAR_STRING = JSON.stringify(
  DEFAULT_GALGAME_FILTER_SELECTION
)
export const DEFAULT_GALGAME_MONTH_STRING = JSON.stringify(
  DEFAULT_GALGAME_FILTER_SELECTION
)
export const DEFAULT_GALGAME_MIN_RATING_COUNT = 10
export const DEFAULT_TAG_COMPANY_MIN_RATING_COUNT = 0
export const MAX_GALGAME_MIN_RATING_COUNT = 999999

// 作品列表一页的条数, 也是 schema 收的上限。界面只发这个值, 只有它进共享缓存
// (app/api/utils/galgameListCache.ts): 界面改用别的条数要连这里一起改, 否则列表一律回源
export const GALGAME_LIST_PAGE_SIZE = 24
// 标签列表与会社列表一页的条数, 约束同上 (准入在 server/tag/cache.ts 与 server/company/cache.ts)
export const TAG_COMPANY_LIST_PAGE_SIZE = 100

// 评分人数门槛只在按评分排序时生效, 其余排序一律不筛 (/api/galgame 恒生效, 不经这里)
export const effectiveMinRatingCount = (
  sortField: GalgameSearchSortField,
  minRatingCount: number
) => (sortField === 'rating' ? minRatingCount : 0)

// 「最低评分人数」输入框的原始值: 取整并夹到 0～上限 (服务端只收这个范围的整数, 小数或越界会让
// 整个列表报错); 清空得 0, 不是数字返回 null, 调用方忽略这次输入
export const normalizeMinRatingCountInput = (raw: string): number | null => {
  const parsed = Number(raw)
  if (Number.isNaN(parsed)) {
    return null
  }
  return Math.min(MAX_GALGAME_MIN_RATING_COUNT, Math.max(0, Math.trunc(parsed)))
}

export const getSearchParamValue = (
  value: string | string[] | null | undefined
) => {
  return Array.isArray(value) ? value[0] : (value ?? undefined)
}

// 年份与月份在 buildGalgameDateFilter 中做笛卡尔积, 元素数量无上限时
// 单个请求可展开出数万个 LIKE 谓词。年份选项为 all/future/unknown +
// (当前年 - 1979), 2026 年共 50 项且每年 +1, 月份选项 13 项, 64 覆盖两者
export const MAX_GALGAME_FILTER_VALUES = 64

// 元素会原样进 PG 的前缀匹配与 Meilisearch 的 filter: 带 NUL 或孤立代理的不算合法载荷
// (前者让 PG 报错, 后者让 Meilisearch 判请求体非法), 与坏 JSON 一样回落到默认选项
const isStringArray = (value: unknown): value is string[] => {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item) =>
        typeof item === 'string' && item.length > 0 && isWellFormedText(item)
    )
  )
}

// 服务端 schema 用它对「合法字符串数组但元素数越界」硬拒, 对齐 /api/search
// 的 z.array().max; 畸形载荷返回 false, 仍由 parseGalgameFilterArray 回落容错
export const exceedsGalgameFilterLimit = (value: string) => {
  try {
    const parsed = JSON.parse(value)
    return isStringArray(parsed) && parsed.length > MAX_GALGAME_FILTER_VALUES
  } catch {
    return false
  }
}

export const parseGalgameFilterArray = (value: string | null | undefined) => {
  if (!value) {
    return [...DEFAULT_GALGAME_FILTER_SELECTION]
  }

  try {
    const parsed = JSON.parse(value)

    return isStringArray(parsed) && parsed.length <= MAX_GALGAME_FILTER_VALUES
      ? parsed
      : [...DEFAULT_GALGAME_FILTER_SELECTION]
  } catch {
    return [...DEFAULT_GALGAME_FILTER_SELECTION]
  }
}

// 只处理缺省, 不做回落: 参数存在即原样透传 (含 NaN / 越界 / 小数),
// 由 validations schema 硬拒渲染整页错误 —— 坏参数不静默修正
export const toNumberParam = (
  value: string | null | undefined,
  fallback: number
) => {
  return value === null || value === undefined ? fallback : Number(value)
}

// debounced 筛选 (评分人数阈值) 不重置页码, 收紧后页码可能越界;
// 响应到达时判定并重置到第 1 页自愈。
// page > 1 保证至多触发一次, 不会因 total 与列表不一致而循环
export const kunShouldResetOverflowPage = (
  total: number,
  listLength: number,
  page: number
) => {
  return total > 0 && listLength === 0 && page > 1
}

// 关键词搜索的两个引擎结果集与顺序不等价。翻页途中引擎换了 (索引故障或恢复),
// 第 n 页与此前看过的各页对不上, 会重复或漏条: 回到第 1 页重新开始。
// firstPageEngine 是第 1 页应答用的引擎; page > 1 保证至多触发一次
export const kunShouldResetEnginePage = (
  firstPageEngine: GalgameSearchEngine | null,
  engine: GalgameSearchEngine,
  page: number
) => {
  return page > 1 && firstPageEngine !== null && engine !== firstPageEngine
}
