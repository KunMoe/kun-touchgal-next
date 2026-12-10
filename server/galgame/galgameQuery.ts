import type { GalgameSortField, GalgameSortOrder } from '~/utils/galgameFilter'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { KunIdTail } from '~/server/db/offsetPage'

interface BuildGalgameWhereOptions {
  selectedType?: string
  selectedLanguage?: string
  selectedPlatform?: string
  minRatingCount?: number
  visibilityWhere: Prisma.patchWhereInput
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
): Prisma.patchWhereInput => {
  const query = canonicalizeGalgameDateQuery(years, months)
  if (query.kind === 'any') {
    return {}
  }

  const dateConditions: Prisma.patchWhereInput[] = query.special.map(
    (year) => ({ released: year })
  )

  if (query.months === 'all') {
    dateConditions.push(
      ...query.exact.map((year) => ({
        released: {
          startsWith: year
        }
      }))
    )
  } else {
    const exactMonths = query.months
    dateConditions.push(
      ...query.exact.flatMap((year) =>
        exactMonths.map((month) => ({
          released: {
            startsWith: `${year}-${month}`
          }
        }))
      )
    )
  }

  // 月份为空时具体年份拼不出条件, 只剩 future / unknown 或不筛
  return dateConditions.length > 0 ? { OR: dateConditions } : {}
}

export const buildGalgameWhere = ({
  selectedType = 'all',
  selectedLanguage = 'all',
  selectedPlatform = 'all',
  minRatingCount = 0,
  visibilityWhere
}: BuildGalgameWhereOptions): Prisma.patchWhereInput => {
  return {
    ...(selectedType !== 'all' && { type: { has: selectedType } }),
    ...(selectedLanguage !== 'all' && { language: { has: selectedLanguage } }),
    ...(selectedPlatform !== 'all' && { platform: { has: selectedPlatform } }),
    ...(minRatingCount > 0 && {
      rating_stat: {
        count: {
          gte: minRatingCount
        }
      }
    }),
    ...visibilityWhere
  }
}

const buildGalgamePrimaryOrderBy = (
  sortField: GalgameSortField,
  sortOrder: GalgameSortOrder
): Prisma.patchOrderByWithRelationInput => {
  if (sortField === 'favorite') {
    return { favorite_count: sortOrder }
  }

  if (sortField === 'rating') {
    return { rating_stat: { avg_overall: sortOrder } }
  }

  // 无法解析的发售日期 (unknown / TBA / 空) 为 NULL, 升降序都排末尾;
  // PG 降序默认 NULLS FIRST, 须显式声明
  if (sortField === 'released') {
    return { released_sort: { sort: sortOrder, nulls: 'last' } }
  }

  // 其余字段与列同名。新增排序字段要么在上面写分支, 要么 (与 patch 的列同名时) 加进这张
  // 列名表, 否则这里类型检查不过; 表里写了 patch 上没有的名字会被 Extract 剔掉, 同样不过
  const column: Extract<
    keyof Prisma.patchOrderByWithRelationInput,
    'resource_update_time' | 'created' | 'view' | 'download'
  > = sortField
  return { [column]: sortOrder }
}

// id 恒作末位稳定 tiebreaker, 对齐 buildGalgameSearchSort:
// ORDER BY 不唯一时 PG 对并列行的 LIMIT/OFFSET 结果不稳定, 翻页会重复/漏条
export const buildGalgameOrderBy = (
  sortField: GalgameSortField,
  sortOrder: GalgameSortOrder
): [Prisma.patchOrderByWithRelationInput, KunIdTail] => [
  buildGalgamePrimaryOrderBy(sortField, sortOrder),
  { id: 'desc' }
]
