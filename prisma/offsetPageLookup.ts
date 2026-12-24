import {
  BinaryExpr,
  ColumnRef,
  ProjectionItem,
  SubqueryExpr
} from '@prisma/orm-postgres/relational-core/ast'
import type { SqlMiddleware } from '@prisma/orm-postgres/family-runtime'
import type {
  AnyQueryAst,
  SelectAst
} from '@prisma/orm-postgres/relational-core/ast'

// 带 OFFSET 的读取先定出这一页是哪几行, 再取这几行的列与关系。
//
// Prisma 8 把 include 与关系计数编译成投影里的相关子查询, 一次读取是一条语句。而 PostgreSQL 的
// OFFSET 排在投影之后: 被跳过的每一行也先把那几个子查询算一遍, 页码越深越慢。同一份数据实测
// (2026-12-24, PG 17, 12 万条评论 / 3.7 万条资源), 改写之前 /api/resource 的第 374 页要 242 ms、
// 后台评论的第 4000 页 782 ms; Prisma 7 (每个关系另发一条语句) 分别是 17 ms 与 85 ms。
//
//   SELECT <列>, (<子查询>) FROM t WHERE <条件> ORDER BY <键> LIMIT $1 OFFSET $2
//   →
//   SELECT <列>, (<子查询>) FROM t
//   WHERE t.id IN (SELECT t.id FROM t WHERE <条件> ORDER BY <键> LIMIT $1 OFFSET $2)
//   ORDER BY <键>
//
// 子查询只对这一页算, 没有索引可用的排序也只搬 id 与排序键, 上面两处降到 11 ms 与 16 ms。取到的行与
// 次序不变: 里外两层在同一条语句里, 看的是同一个快照; 排序键的末位是主键 (server/db/offsetPage.ts),
// 是全序, 里层选出哪些行、外层排成什么次序都是定死的。
//
// 另一个办法是在契约里去掉 db.jsonAgg, 让 Prisma 把每个关系改成单独一条语句: 深页同样不慢, 但所有
// 带关系的读取都多出往返, 浅页反而变慢, 没有采用。
//
// offset 只从 server/db/offsetPage.ts 写出 (lint 的 kun/inv-page-01), 所以不必按调用点登记: 单表、
// 单列主键的读取一律这样改写。别的形状 (联表、去重、分组、行锁) 原样放行, 结果同样正确

type PrimaryKeyOf = (table: string) => readonly string[]

const isPlainPage = (ast: SelectAst) =>
  ast.offset !== undefined &&
  !ast.joins?.length &&
  !ast.distinct &&
  !ast.distinctOn?.length &&
  !ast.groupBy?.length &&
  !ast.having &&
  !ast.locking?.length

export const lookUpPageById = (
  ast: AnyQueryAst,
  primaryKeyOf: PrimaryKeyOf
): SelectAst | undefined => {
  if (
    ast.kind !== 'select' ||
    ast.from?.kind !== 'table-source' ||
    !isPlainPage(ast)
  ) {
    return undefined
  }
  const [key, ...rest] = primaryKeyOf(ast.from.name)
  if (key === undefined || rest.length > 0) {
    return undefined
  }
  // 里层沿用同一个表名: SQL 的作用域里它指里层自己那张表, 条件与排序键原样搬进去就行
  const id = ColumnRef.of(ast.from.alias ?? ast.from.name, key)
  const page = ast.withProjection([ProjectionItem.of(key, id)])
  return ast
    .withWhere(BinaryExpr.in(id, SubqueryExpr.of(page)))
    .withLimit(undefined)
    .withOffset(undefined)
}

export const kunOffsetPageLookup: SqlMiddleware = {
  name: 'kun-offset-page-lookup',
  familyId: 'sql',
  async beforeCompile(draft, { contract }) {
    const ast = lookUpPageById(
      draft.ast,
      (table) =>
        contract.storage.namespaces.public.entries.table?.[table]?.primaryKey
          ?.columns ?? []
    )
    return ast && { ...draft, ast }
  }
}
