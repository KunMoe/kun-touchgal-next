import { kunBigint, kunSql } from '~/prisma/builder'
import type { OrderByItem } from '@prisma/orm-postgres/relational-core/ast'

// offset 分页 (limit / offset) 的全序前提 (T71)。
//
// 写了非唯一的排序键, Prisma 就原样发出 ORDER BY <键> LIMIT n OFFSET m, 不补决胜列。PostgreSQL 对
// 并列行在不同的 LIMIT / OFFSET 下 (top-N 堆排序的界不同, 或干脆换了计划) 不保证先后一致: 并列组跨
// 页边界时, 有的行在两页各出现一次, 有的行哪一页都不出现。计数类的列大量并列; created 由应用侧按
// 毫秒打点, 同一毫秒写入的行 (批量操作、并发请求) 同样并列。
//
// 所以 offset 只从这里写出 (lint 的 kun/inv-page-01 执法), 而这里的 orderBy 是末位为本模型主键
// { id } 的元组: 没有决胜列的写法过不了类型, 普通的 X[] 变量也传不进来 (类型证明不了它的末位)。
// 类型只约束末位有主键, 不约束方向: 方向跟着支撑索引或既有裁定走, 没有索引带着 id 的默认 desc。
// 排序键写成数据 ({ 列: 方向 }) 而不是 orderBy 的回调: 回调的类型里没有列名, 约束不了末位。
//
// 返回值是查询片段, 用 .with(kunPageSlice(input, [...])) 接到集合上, 一并写好 orderBy / limit /
// offset。用了它的查询不再另写 orderBy / limit: 另写的排序键接在这里给的前头或后头 (盖不掉收尾的主键,
// 但先后变了), 写在后面的 limit 会盖掉这里给的条数 (kun/inv-page-02 报)。
//
// 发出去的语句由 prisma/offsetPageLookup.ts 改写成「先按这里的条件与排序定出这一页的 id, 再取这几行
// 的列与关系」, 深页不会把跳过的行的关系也算一遍。
//
// 不在这里的: 列表 + count 的包装、两者的 where 同源、页码钳制 (越界页返回 [] 是刻意的)。
// offset 固有的「两次请求之间有行插入或删除, 后面的页错位一条」也不归它管

export type KunSortOrder = 'asc' | 'desc'
type KunSort =
  | KunSortOrder
  | { readonly sort: KunSortOrder; readonly nulls: 'first' | 'last' }

// 一个排序键只写一列: { created: 'desc' }、{ released_sort: { sort: 'desc', nulls: 'last' } }。
// 也可以隔一层关系: 按多对一那一侧的列 { rating_stat: { avg_overall: 'desc' } }, 按关联行的数目
// { like_by: { _count: 'desc' } }
export type KunOrderKey = {
  readonly [column: string]:
    KunSort | { readonly [column: string]: KunSort | undefined } | undefined
}

export type KunIdTail = { readonly id: KunSortOrder }

// readonly 的元组也收: 产出方可以写成 as const
export type KunTotalOrderBy<O> = readonly [...O[], KunIdTail]

export interface KunPageInput {
  page: number
  limit: number
}

interface Sortable {
  asc(options?: { nulls?: 'first' | 'last' }): OrderByItem
  desc(options?: { nulls?: 'first' | 'last' }): OrderByItem
}

type Intersect<U> = (U extends unknown ? (value: U) => void : never) extends (
  value: infer I
) => void
  ? I
  : never

// 排序键点名的那些列。集合的字段访问器要给得出它们: 键名拼错或写了别的模型的列, .with 就编译不过。
// 键名是算出来的 ({ [sortField]: 'desc' }) 时类型里只有 string, 编译期查不了, 运行时由 Prisma 拒绝
type FieldsNamedBy<O> = Intersect<
  O extends unknown
    ? {
        readonly [
          K in keyof O as string extends K
            ? never
            : O[K] extends undefined
              ? never
              : K extends '_count'
                ? 'count'
                : K
        ]-?: K extends '_count'
          ? () => Sortable
          : Exclude<O[K], undefined> extends KunSort
            ? Sortable
            : FieldsNamedBy<Exclude<O[K], undefined>>
      }
    : never
>

// 片段的参数类型只要求「按这些列排得了序」; 返回 any 时 .with 的结果类型就是接收者自己, 已经选好的
// 列与关系原样保留
type KunOrdering<O> = (rows: {
  orderBy(keys: ((fields: FieldsNamedBy<O>) => OrderByItem)[]): unknown
}) => any

type BoundCount = ReturnType<typeof boundCount>

interface Pageable {
  orderBy(keys: ((fields: unknown) => OrderByItem)[]): Pageable
  limit(count: BoundCount): Pageable
  offset(count: BoundCount): Pageable
}

// 条数与偏移绑定成参数。直接交数字的话 Prisma 把它写进 SQL 文本, 而语句按文本命名、在每条连接上
// 只增不减地缓存 (prisma/pgClient.ts): 每个页码各留一条预备语句, 数目由访客给的页码决定
const boundCount = (count: number) =>
  kunSql`${kunBigint(count)}`.returns('pg/int8number@1')

const isSort = (value: object | KunSort): value is KunSort =>
  typeof value === 'string' || 'sort' in value

const orderItem = (fields: unknown, key: KunOrderKey): OrderByItem => {
  const named = Object.entries(key).filter(([, sort]) => sort !== undefined)
  if (named.length !== 1) {
    throw new Error('[offsetPage] 一个排序键只写一列, 多列分成多个键')
  }
  const [column, sort] = named[0] as [string, KunSort | KunOrderKey]
  const record = fields as Record<string, unknown>
  if (!isSort(sort)) {
    return orderItem(record[column], sort)
  }
  const field = (
    column === '_count'
      ? (record as unknown as { count(): Sortable }).count()
      : record[column]
  ) as Sortable
  return typeof sort === 'string'
    ? field[sort]()
    : field[sort.sort]({ nulls: sort.nulls })
}

const toSelectors = (orderBy: readonly KunOrderKey[]) =>
  orderBy.map((key) => (fields: unknown) => orderItem(fields, key))

export const kunOffsetSlice = <const O extends KunOrderKey = never>(
  offset: number,
  take: number,
  orderBy: KunTotalOrderBy<O>
): KunOrdering<O | KunIdTail> => {
  const selectors = toSelectors(orderBy)
  return (rows) =>
    (rows as unknown as Pageable)
      .orderBy(selectors)
      .limit(boundCount(take))
      .offset(boundCount(offset))
}

export const kunPageSlice = <const O extends KunOrderKey = never>(
  input: KunPageInput,
  orderBy: KunTotalOrderBy<O>
) => kunOffsetSlice((input.page - 1) * input.limit, input.limit, orderBy)

// 只排序、不分页: 同一份声明式的键既给分页的查询、也给取整份的查询时用
export const kunOrder = <const O extends KunOrderKey = never>(
  orderBy: KunTotalOrderBy<O>
): KunOrdering<O | KunIdTail> => {
  const selectors = toSelectors(orderBy)
  return (rows) => (rows as unknown as Pageable).orderBy(selectors)
}
