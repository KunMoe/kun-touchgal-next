import { KUN_HIDDEN_COLUMNS } from '~/prisma/columnPolicy'
import type { SqlMiddleware } from '@prisma/orm-postgres/family-runtime'
import type {
  AnyExpression,
  AnyFromSource,
  AnyQueryAst,
  ProjectionItem
} from '@prisma/orm-postgres/relational-core/ast'

// 有隐藏列的表 (prisma/columnPolicy.ts) 不许整行读出来。
//
// Prisma 8 没有「某列默认不读」的配置: 没写 select 的查询、include 进来的整个关系、写操作返回的
// 整行都带着全部列, 密码与邮箱也在里面。这个中间件在语句编译成 SQL 之前看它的 AST, 发现投影
// 恰好是整张表就拒绝执行。点名取回的 (select 里写出列名) 照常放行。
//
// 判据是「覆盖了这张表的全部列」, 不是「含有隐藏列」: ORM 的默认投影总是全部列, 而点名读取
// 一列隐藏列是正当用法, 光看单条语句分不出对错, 那一半交给评审。

const HIDDEN_TABLES: ReadonlyMap<string, readonly string[]> = new Map(
  Object.entries(KUN_HIDDEN_COLUMNS)
)

type TableColumns = (table: string) => readonly string[]

export class KunHiddenColumnError extends Error {
  constructor(table: string) {
    super(
      `[prisma] 对 ${table} 的整行读取被拒绝: 这张表有不该离开数据访问层的列 ` +
        `(${HIDDEN_TABLES.get(table)?.join(', ')})。在查询或 include 的回调里写 .select(...), ` +
        '只要影响行数的写用 updateAndCount / deleteAndCount / createAndCount (见 prisma/columnPolicy.ts)'
    )
    this.name = 'KunHiddenColumnError'
  }
}

const assertProjection = (
  table: string,
  projection: readonly ProjectionItem[],
  columnsOf: TableColumns
) => {
  if (!HIDDEN_TABLES.has(table)) {
    return
  }
  const read = new Set(
    projection.flatMap(({ expr }) =>
      expr.kind === 'column-ref' ? [expr.column] : []
    )
  )
  if (columnsOf(table).every((column) => read.has(column))) {
    throw new KunHiddenColumnError(table)
  }
}

// include 编译成投影里的子查询, 一层套一层; 关系过滤与排序里的子查询只投影常量或聚合, 同样会被
// 走到, 但不会命中
const visitSource = (
  source: AnyFromSource | undefined,
  columnsOf: TableColumns
) => {
  if (source?.kind === 'derived-table-source') {
    assertNoWholeRow(source.query, columnsOf)
  }
}

const visitProjected = (expr: AnyExpression, columnsOf: TableColumns) => {
  if (expr.kind === 'subquery') {
    assertNoWholeRow(expr.query, columnsOf)
  }
}

export const assertNoWholeRow = (ast: AnyQueryAst, columnsOf: TableColumns) => {
  if (ast.kind === 'raw-query') {
    return
  }
  if (ast.kind !== 'select') {
    assertProjection(ast.table.name, ast.returning ?? [], columnsOf)
    ast.returning?.forEach(({ expr }) => visitProjected(expr, columnsOf))
    return
  }
  const sources = [ast.from, ...(ast.joins ?? []).map((join) => join.source)]
  for (const source of sources) {
    if (source?.kind === 'table-source') {
      const alias = source.alias ?? source.name
      assertProjection(
        source.name,
        ast.projection.filter(
          ({ expr }) => expr.kind === 'column-ref' && expr.table === alias
        ),
        columnsOf
      )
    }
    visitSource(source, columnsOf)
  }
  ast.projection.forEach(({ expr }) => visitProjected(expr, columnsOf))
}

export const kunHiddenColumnGuard: SqlMiddleware = {
  name: 'kun-hidden-columns',
  familyId: 'sql',
  async beforeCompile({ ast }, { contract }) {
    assertNoWholeRow(ast, (table) =>
      Object.keys(
        contract.storage.namespaces.public.entries.table?.[table]?.columns ?? {}
      )
    )
    return undefined
  }
}
