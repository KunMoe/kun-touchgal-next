import type { GalgameSortField, GalgameSortOrder } from '~/utils/galgameFilter'
import { and, or } from '@prisma/orm-postgres/orm-client'
import type { KunFields, KunFilter } from '~/prisma/builder'
import { prefixPattern } from '~/server/db/likePattern'
import { listHas } from '~/server/db/lists'
import type { KunIdTail } from '~/server/db/offsetPage'

interface BuildGalgameWhereOptions {
  selectedType?: string
  selectedLanguage?: string
  selectedPlatform?: string
  minRatingCount?: number
  visibilityWhere: KunFilter<'game'>
}

// 发售年月筛选的规范形: 语义相同的输入得到深相等的值。Prisma 与 Meilisearch
// 两个构造器只读它, 「语义相同 ⇒ 输出相同」由构造保证
export type GalgameDateQuery =
  | { readonly kind: 'any' }
  | {
      readonly kind: 'filtered'
      readonly special: readonly string[]
      readonly exact: readonly string[]
      readonly months: readonly string[] | 'all'
    }

const isSpecialGalgameYear = (year: string) =>
  year === 'future' || year === 'unknown'

// 元素最终拼成 OR / IN, 与顺序和重复无关
const toSortedSet = (values: readonly string[]) => [...new Set(values)].sort()

export const canonicalizeGalgameDateQuery = (
  years: readonly string[],
  months: readonly string[]
): GalgameDateQuery => {
  // (a) 年份里有 all 即不筛, 其余年份与月份都不参与
  if (years.includes('all')) {
    return { kind: 'any' }
  }

  // (b) future / unknown 按值精确相等且不受月份约束, 其余年份与月份组合
  const special = toSortedSet(years.filter(isSpecialGalgameYear))
  const exact = toSortedSet(years.filter((year) => !isSpecialGalgameYear(year)))

  // (c) 年份为空时拼不出任何条件, 两个构造器都不筛
  if (special.length === 0 && exact.length === 0) {
    return { kind: 'any' }
  }

  // (d) 没有具体年份时月份不参与; (e) 月份里有 all 即只按年筛。
  // 月份为空 (schema 拦在入口之外) 原样保留: basic 引擎丢掉具体年份的条件,
  // 索引一条都不命中, 两者各自的行为都不变
  const canonicalMonths =
    exact.length === 0 || months.includes('all') ? 'all' : toSortedSet(months)

  return { kind: 'filtered', special, exact, months: canonicalMonths }
}

export const buildGalgameDateFilter = (
  years: string[],
  months: string[]
): KunFilter<'game'> => {
  const query = canonicalizeGalgameDateQuery(years, months)

  return (game) => {
    if (query.kind === 'any') {
      return and()
    }

    // 具体年份 (与月份) 是 released 的前缀
    const prefixes =
      query.months === 'all'
        ? query.exact
        : query.exact.flatMap((year) =>
            (query.months as readonly string[]).map(
              (month) => `${year}-${month}`
            )
          )
    const conditions = [
      ...query.special.map((year) => game.released.eq(year)),
      ...prefixes.map((prefix) => game.released.like(prefixPattern(prefix)))
    ]

    // 月份为空时具体年份拼不出条件, 只剩 future / unknown 或不筛。空的 or() 恒假, 不能直接交出去
    return conditions.length > 0 ? or(...conditions) : and()
  }
}

export const buildGalgameWhere =
  ({
    selectedType = 'all',
    selectedLanguage = 'all',
    selectedPlatform = 'all',
    minRatingCount = 0,
    visibilityWhere
  }: BuildGalgameWhereOptions): KunFilter<'game'> =>
  (game) =>
    and(
      ...(selectedType !== 'all' ? [listHas(game.type, selectedType)] : []),
      ...(selectedLanguage !== 'all'
        ? [listHas(game.language, selectedLanguage)]
        : []),
      ...(selectedPlatform !== 'all'
        ? [listHas(game.platform, selectedPlatform)]
        : []),
      ...(minRatingCount > 0
        ? [game.rating_stat.some((stat) => stat.count.gte(minRatingCount))]
        : []),
      visibilityWhere(game)
    )

// 其余排序字段与 game 的列同名; 写了 game 上没有的名字会被 Extract 剔掉, 下面的赋值就过不了类型
type GalgameSortColumn = Extract<
  keyof KunFields<'game'>,
  'resource_update_time' | 'created' | 'view' | 'download'
>

type GalgameOrderKey =
  | { favorite_count: GalgameSortOrder }
  | { rating_stat: { weighted: GalgameSortOrder } }
  | { released_sort: { sort: GalgameSortOrder; nulls: 'last' } }
  | { [K in GalgameSortColumn]?: GalgameSortOrder }

const buildGalgamePrimaryOrderBy = (
  sortField: GalgameSortField,
  sortOrder: GalgameSortOrder
): GalgameOrderKey => {
  if (sortField === 'favorite') {
    return { favorite_count: sortOrder }
  }

  // 按加权分排, 不按卡片上显示的算术平均: 否则一两票的满分作品占满前排
  if (sortField === 'rating') {
    return { rating_stat: { weighted: sortOrder } }
  }

  // 无法解析的发售日期 (unknown / TBA / 空) 为 NULL, 升降序都排末尾;
  // PG 降序默认 NULLS FIRST, 须显式声明
  if (sortField === 'released') {
    return { released_sort: { sort: sortOrder, nulls: 'last' } }
  }

  // 新增排序字段要么在上面写分支, 要么 (与 game 的列同名时) 加进 GalgameSortColumn, 否则这里
  // 类型检查不过
  const column: GalgameSortColumn = sortField
  return { [column]: sortOrder }
}

// id 恒作末位稳定 tiebreaker, 对齐 buildGalgameSearchSort:
// ORDER BY 不唯一时 PG 对并列行的 LIMIT/OFFSET 结果不稳定, 翻页会重复/漏条
export const buildGalgameOrderBy = (
  sortField: GalgameSortField,
  sortOrder: GalgameSortOrder
): [GalgameOrderKey, KunIdTail] => [
  buildGalgamePrimaryOrderBy(sortField, sortOrder),
  { id: 'desc' }
]
