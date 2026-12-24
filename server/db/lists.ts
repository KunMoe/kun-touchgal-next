import { kunSql, kunTextArray } from '~/prisma/builder'

// 数组列 (text[] / int[]) 的读与过滤。
//
// 这些列在库里可空, 元素也没有非空约束, Prisma 8 的行类型如实写成 (T | null)[] | null。NULL 是真
// 会有的: 没有列默认值的数组列, 建行时省略它, 写进去的就是 NULL (7 读的时候把它换成 [], 8 不换)。
// 应用里没有「数组为 NULL」这种含义, 所以读出来一律过 kunList, 当成空数组

export const kunList = <T>(value: readonly (T | null)[] | null): T[] =>
  (value ?? []).filter((item): item is T & {} => item !== null)

// Prisma 8 的 where 没有数组运算符, 下面两个条件用带类型的原生片段写 PostgreSQL 的 @> 与 &&,
// 都走得了数组列上的 GIN 索引。列直接取自 where 回调的模型访问器, 限定名由 Prisma 按它所在的查询
// (关系子查询里是别名) 写出:
//   prisma.orm.public.game.where((game) => listHas(game.type, 'pc'))
//   and(listHas(game.type, 'pc'), game.status.eq(0))
// 列为 NULL 时结果是 NULL, 这一行不命中 (套在 not 里也不命中)

type TextListColumn = Parameters<typeof kunSql>[1] & {
  readonly returnType: {
    readonly codecId: 'pg/text@1'
    readonly input?: readonly (string | null)[] | null
  }
}

// 列里有这个值
export const listHas = (column: TextListColumn, value: string) =>
  kunSql`${column} @> ${kunTextArray([value])}`.returns('pg/bool@1')

// 列与这组值有交集; 这组值为空时恒假
export const listHasSome = (
  column: TextListColumn,
  values: readonly string[]
) => kunSql`${column} && ${kunTextArray(values)}`.returns('pg/bool@1')
