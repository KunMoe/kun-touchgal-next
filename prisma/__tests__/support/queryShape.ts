import { and } from '@prisma/orm-postgres/orm-client'
import { kunContract } from '~/prisma/builder'
import type {
  CollectionState,
  IncludeExpr
} from '@prisma/orm-postgres/orm-client'
import type {
  AnyExpression,
  AnyQueryAst,
  ColumnRef,
  ExistsExpr,
  OrderByItem,
  RawQueryAst,
  SelectAst
} from '@prisma/orm-postgres/relational-core/ast'

// 把一条 Prisma 查询还原成普通对象, 供 mock 掉 ~/prisma/index 的测试断言。
//
// 查询是链式拼出来的, 条件、投影与排序都已经是 SQL 的语法树; 直接比语法树, 断言会写成上百行。
// 这里按下面的约定还原, 只认本仓库用得到的写法, 认不出的一律抛错 (不静默丢掉一个条件):
//
//   where     相等写成 { 列: 值 }, 其余写成 { 列: { not / in / notIn / gt / gte / lt / lte / like /
//             ilike / has / hasSome: 值 } }; 同一层的 AND 合并进一个对象, 同一列撞上了才放进 AND
//             数组, 几个 NOT 写成 { NOT: [条件, …] }; 对多的关系写成 { 关系名: { some / none: 条件 } }, 对一的关系命中时直接是
//             { 关系名: 条件 }; 原生片段写成 { SQL: { sql, values } }
//   select    { 列: true, 关系名: 还原后的子查询 }; 没写 select 时只有 include: { 关系名: 子查询 }。
//             关系计数是 { count: true }, combine 是 { combine: { 名字: … } }
//   orderBy   [{ 列: 'desc' }, …]; 按关系计数是 { 关系名: { count: 'desc' } }
//   limit / offset / distinct / lock ('FOR UPDATE SKIP LOCKED')
//   原生 SQL  { sql: '折叠空白、参数写成 ? 的全文', values: [按先后的参数] }

export type WhereShape = Record<string, unknown>

export interface QueryShape {
  where?: WhereShape
  select?: Record<string, unknown>
  include?: Record<string, unknown>
  orderBy?: Record<string, unknown>[]
  distinct?: string[]
  limit?: unknown
  offset?: unknown
  lock?: string
}

export interface SqlShape {
  sql: string
  values: unknown[]
}

interface ModelMeta {
  storage: { table: string }
  relations: Record<
    string,
    {
      cardinality: string
      to: { model: string }
      on: { localFields: readonly string[]; targetFields: readonly string[] }
    }
  >
}

const MODELS = kunContract.domain.namespaces.public.models as unknown as Record<
  string,
  ModelMeta
>

export const kunModelNames = Object.keys(MODELS)

// 语法树里的表名 (自关联时是别名) → 模型名
type Scope = ReadonlyMap<string, string>

const scopeOf = (model: string): Scope =>
  new Map([[MODELS[model].storage.table, model]])

const unsupported = (what: string, node: unknown): never => {
  throw new Error(
    `queryShape: 认不出的${what} ${JSON.stringify(node, (key, value) =>
      key === 'codec' ? undefined : value
    )?.slice(0, 400)}`
  )
}

// 运算符对象与 jsonb / Date 之类的参数值长得一样, 合并时要分得开
const operators = new WeakSet<object>()
const operator = (shape: Record<string, unknown>) => {
  operators.add(shape)
  return shape
}
const isOperator = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && operators.has(value)

// 几个条件同时成立时的形状。期望值也用它拼: 条件多、同一列反复出现的查询 (搜索) 逐项写出来,
// 不必手工去算哪一项落在顶层、哪一项进 AND。同一列上的几个运算符写在同一个对象里再交进来
export const allOf = (...parts: WhereShape[]): WhereShape => {
  const merged: WhereShape = {}
  const colliding: WhereShape[] = []
  for (const part of parts) {
    for (const [key, value] of Object.entries(part)) {
      const existing = merged[key]
      if (key === 'AND') {
        colliding.push(...(value as WhereShape[]))
      } else if (!(key in merged)) {
        merged[key] = value
      } else if (key === 'NOT') {
        merged[key] = [existing, value].flat()
      } else if (
        isOperator(existing) &&
        isOperator(value) &&
        Object.keys(value).every((name) => !(name in existing))
      ) {
        merged[key] = operator({ ...existing, ...value })
      } else {
        colliding.push({ [key]: value })
      }
    }
  }
  return colliding.length ? { ...merged, AND: colliding } : merged
}

const modelOf = (table: string, scope: Scope) =>
  scope.get(table) ?? unsupported('表', table)

const valueOf = (node: AnyExpression, scope: Scope): unknown => {
  switch (node.kind) {
    case 'param-ref':
    case 'literal':
      return node.value
    case 'list':
      return node.values.map((item) => valueOf(item as AnyExpression, scope))
    case 'column-ref':
      return { column: `${modelOf(node.table, scope)}.${node.column}` }
    case 'raw-expr':
      return describeSql(node.parts)
    default:
      return unsupported('值', node)
  }
}

const isColumn = (node: unknown): node is ColumnRef =>
  (node as ColumnRef | undefined)?.kind === 'column-ref'

// 关系子查询的 where 是「连接条件 AND 调用方的条件」。连接条件是子表与外层表的列相等
const splitJoin = (query: SelectAst, inner: string) => {
  const parts =
    query.where?.kind === 'and'
      ? [...query.where.exprs]
      : query.where
        ? [query.where]
        : []
  const pairs: { target: string; local: ColumnRef }[] = []
  const rest: AnyExpression[] = []
  for (const part of parts) {
    if (
      part.kind === 'binary' &&
      part.op === 'eq' &&
      isColumn(part.left) &&
      isColumn(part.right) &&
      part.left.table === inner &&
      part.right.table !== inner
    ) {
      pairs.push({ target: part.left.column, local: part.right })
    } else {
      rest.push(part)
    }
  }
  return { pairs, rest }
}

const relatedQuery = (query: SelectAst, scope: Scope) => {
  if (query.from?.kind !== 'table-source') {
    return unsupported('关系子查询', query.from)
  }
  const { name, alias = name } = query.from
  const { pairs, rest } = splitJoin(query, alias)
  const parent = modelOf(pairs[0]?.local.table ?? '', scope)
  const found = Object.entries(MODELS[parent].relations).find(
    ([, { on, to }]) =>
      MODELS[to.model].storage.table === name &&
      on.targetFields.length === pairs.length &&
      on.targetFields.every((field, index) =>
        pairs.some(
          ({ target, local }) =>
            target === field && local.column === on.localFields[index]
        )
      )
  )
  if (!found) {
    return unsupported('关系', { parent, name, pairs })
  }
  const [relation, { to, cardinality }] = found
  return {
    relation,
    rest,
    toMany: cardinality === '1:N',
    scope: new Map([...scope, [alias, to.model]])
  }
}

const describeExists = (node: ExistsExpr, scope: Scope): WhereShape => {
  const related = relatedQuery(node.subquery, scope)
  const condition = allOf(
    ...related.rest.map((part) => describeCondition(part, related.scope))
  )
  return {
    [related.relation]:
      related.toMany || node.notExists
        ? operator({ [node.notExists ? 'none' : 'some']: condition })
        : condition
  }
}

// server/db/lists.ts 的两个数组条件是原生片段, 按运算符认回来
const describeListCondition = (
  parts: readonly unknown[],
  scope: Scope
): WhereShape | undefined => {
  const [, column, sign, param] = parts as [
    string,
    AnyExpression,
    string,
    AnyExpression
  ]
  if (parts.length !== 5 || !isColumn(column) || param?.kind !== 'param-ref') {
    return undefined
  }
  modelOf(column.table, scope)
  const values = param.value as unknown[]
  switch (sign.trim()) {
    case '@>':
      return { [column.column]: operator({ has: values[0] }) }
    case '&&':
      return { [column.column]: operator({ hasSome: values }) }
    default:
      return undefined
  }
}

const describeComparison = (
  node: Extract<AnyExpression, { kind: 'binary' }>,
  scope: Scope
): WhereShape => {
  if (!isColumn(node.left)) {
    return {
      SQL: describeSql(['', node.left, ` ${node.op} `, node.right, ''])
    }
  }
  modelOf(node.left.table, scope)
  const value = valueOf(node.right as AnyExpression, scope)
  const { column } = node.left
  switch (node.op) {
    case 'eq':
      return { [column]: value }
    case 'neq':
      return { [column]: operator({ not: value }) }
    default:
      return { [column]: operator({ [node.op]: value }) }
  }
}

const describeCondition = (node: AnyExpression, scope: Scope): WhereShape => {
  switch (node.kind) {
    case 'and':
      return allOf(...node.exprs.map((part) => describeCondition(part, scope)))
    case 'or':
      return { OR: node.exprs.map((part) => describeCondition(part, scope)) }
    case 'not':
      return { NOT: describeCondition(node.expr, scope) }
    case 'exists':
      return describeExists(node, scope)
    case 'binary':
      return describeComparison(node, scope)
    case 'null-check': {
      if (!isColumn(node.expr)) {
        return unsupported('空值判断', node)
      }
      return {
        [node.expr.column]: node.isNull ? null : operator({ not: null })
      }
    }
    case 'operation': {
      const [argument] = node.args
      if (!isColumn(node.self) || node.args.length !== 1) {
        return unsupported('运算', node)
      }
      return {
        [node.self.column]: operator({
          [node.method]: valueOf(argument as AnyExpression, scope)
        })
      }
    }
    case 'raw-expr':
      return (
        describeListCondition(node.parts, scope) ?? {
          SQL: describeSql(node.parts)
        }
      )
    default:
      return unsupported('条件', node)
  }
}

const describeOrder = (item: OrderByItem, scope: Scope) => {
  const direction = item.nulls
    ? { sort: item.dir, nulls: item.nulls }
    : item.dir
  if (isColumn(item.expr)) {
    return { [item.expr.column]: direction }
  }
  if (item.expr.kind === 'raw-expr') {
    return { SQL: describeSql(item.expr.parts), direction }
  }
  if (item.expr.kind !== 'subquery') {
    return unsupported('排序', item)
  }
  const { relation } = relatedQuery(item.expr.query, scope)
  const [{ expr }] = item.expr.query.projection
  if (expr.kind === 'aggregate') {
    return { [relation]: { [expr.fn]: direction } }
  }
  return isColumn(expr)
    ? { [relation]: { [expr.column]: direction } }
    : unsupported('排序', item)
}

const LOCK_SQL = {
  forUpdate: 'FOR UPDATE',
  forNoKeyUpdate: 'FOR NO KEY UPDATE',
  forShare: 'FOR SHARE',
  forKeyShare: 'FOR KEY SHARE'
} as const
const WAIT_SQL = { nowait: ' NOWAIT', skipLocked: ' SKIP LOCKED' } as const

const describeLock = ({ locking }: CollectionState) =>
  locking
    ?.map(
      ({ strength, waitPolicy }) =>
        LOCK_SQL[strength] + (waitPolicy ? WAIT_SQL[waitPolicy] : '')
    )
    .join(' ')

const describeScalar = (
  model: string,
  { fn, column, state }: NonNullable<IncludeExpr['scalar']>
) => ({ [fn]: column?.column ?? true, ...describeState(model, state) })

const describeInclude = ({
  relatedModelName: model,
  nested,
  scalar,
  combine
}: IncludeExpr): unknown => {
  if (scalar) {
    return describeScalar(model, scalar)
  }
  if (combine) {
    return {
      combine: Object.fromEntries(
        Object.entries(combine).map(([name, branch]) => [
          name,
          branch.kind === 'scalar'
            ? describeScalar(model, branch.selector)
            : describeState(model, (branch as { state: CollectionState }).state)
        ])
      )
    }
  }
  const shape = describeState(model, nested)
  return Object.keys(shape).length ? shape : true
}

// 条数与偏移是数字, 或绑定成参数的数字 (server/db/offsetPage.ts 的 boundCount)
const describeCount = (count: number | AnyExpression): unknown => {
  if (typeof count === 'number') {
    return count
  }
  const [bound, ...rest] =
    count.kind === 'raw-expr' ? count.parts.filter((part) => part !== '') : []
  return typeof bound === 'object' && bound.kind === 'param-ref' && !rest.length
    ? bound.value
    : unsupported('条数', count)
}

const describeWhere = (model: string, { filters }: CollectionState) =>
  allOf(...filters.map((filter) => describeCondition(filter, scopeOf(model))))

export const describeState = (
  model: string,
  state: CollectionState
): QueryShape => {
  const { selectedFields, includes, orderBy, distinct, limit, offset } = state
  const related = Object.fromEntries(
    includes.map((include) => [include.relationName, describeInclude(include)])
  )
  const lock = describeLock(state)
  return {
    ...(state.whereCalled && !state.whereAll
      ? { where: describeWhere(model, state) }
      : {}),
    ...(selectedFields
      ? {
          select: {
            ...Object.fromEntries(selectedFields.map((name) => [name, true])),
            ...related
          }
        }
      : includes.length
        ? { include: related }
        : {}),
    ...(orderBy?.length
      ? { orderBy: orderBy.map((item) => describeOrder(item, scopeOf(model))) }
      : {}),
    ...(distinct ? { distinct: distinct.map(({ column }) => column) } : {}),
    ...(limit === undefined ? {} : { limit: describeCount(limit) }),
    ...(offset === undefined ? {} : { offset: describeCount(offset) }),
    ...(lock ? { lock } : {})
  }
}

// 写入的值。应用给出的是值、自增自减的表达式, 或关系的嵌套写入 (回调)
const describeValue = (column: string, value: unknown): unknown => {
  if (typeof value === 'function') {
    return value({
      create: (data: unknown) => ({ create: data }),
      connect: (data: unknown) => ({ connect: data })
    })
  }
  const build = (value as { buildAst?: () => AnyExpression } | null)?.buildAst
  if (typeof build !== 'function') {
    return value
  }
  const node = build.call(value)
  if (
    node.kind === 'binary' &&
    (node.op === 'add' || node.op === 'subtract') &&
    isColumn(node.left) &&
    node.left.column === column &&
    (node.right as AnyExpression).kind === 'param-ref'
  ) {
    const amount = (node.right as { value: unknown }).value
    return node.op === 'add' ? { increment: amount } : { decrement: amount }
  }
  return describeSql(['', node, ''])
}

export const describeData = (
  data: Record<string, unknown>
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(data)
      .filter(([, value]) => value !== undefined)
      .map(([column, value]) => [column, describeValue(column, value)])
  )

function describeSql(parts: readonly unknown[]): SqlShape {
  const values: unknown[] = []
  const render = (part: unknown): string => {
    if (typeof part === 'string') {
      return part
    }
    const node = part as AnyExpression
    switch (node.kind) {
      case 'param-ref':
        values.push(node.value)
        return '?'
      case 'raw-expr':
        return node.parts.map(render).join('')
      case 'column-ref':
        return `${node.table}.${node.column}`
      case 'binary':
        return `${render(node.left)} ${node.op} ${render(node.right)}`
      default:
        return unsupported('原生 SQL 片段', node)
    }
  }
  const sql = parts.map(render).join('')
  return { sql: sql.replace(/\s+/g, ' ').trim(), values }
}

const isRawQuery = (ast: AnyQueryAst): ast is RawQueryAst =>
  ast.kind === 'raw-query'

// prisma.query / prisma.execute 收到的语句
export const describePlan = (plan: unknown): SqlShape => {
  const { ast } = plan as { ast: AnyQueryAst }
  return isRawQuery(ast) ? describeSql(ast.parts) : unsupported('语句', ast)
}

// 一个条件函数 (KunFilter) 在某个模型上还原出来的 where, 给直接测条件函数的用例
interface Filterable {
  where(filter: never): { state: CollectionState }
  readonly modelName: string
}

export const whereOf = (rows: Filterable, filter: unknown): WhereShape =>
  describeWhere(rows.modelName, rows.where(filter as never).state)

// 一个还没执行的查询的形状: shapeOf(kunModels.game.with(GalgameCardSelectField)).select
export const shapeOf = (query: unknown): QueryShape => {
  const { modelName, state } = query as {
    modelName: string
    state: CollectionState
  }
  return describeState(modelName, state)
}

// 取得某个模型的列访问器与 { fns }, 用来执行「回调形式的写入数据」
export const columnTools = (rows: Filterable) => {
  let captured: [fields: unknown, tools: unknown] | undefined
  rows.where(((...args: [unknown, unknown]) => {
    captured = args
    return and()
  }) as never)
  return captured as [fields: unknown, tools: unknown]
}
