import { readFileSync } from 'node:fs'
import ts from 'typescript'

// 从类型上认 Prisma 的调用, 供 lint/kunInvariants.mjs 与 lint/kunTypeAware.mjs 的规则使用。
//
// 查询集合 (X.orm.public.<模型> 与它后面的整条链)、嵌套写的回调参数 (comment: (c) => c.deleteAll())、
// SQL 构造器的表, 类型上都带着字面量的模型名 (本仓的模型与表同名)。按类型认而不按写法认: 取了别名、
// 解构出来、拆成几段再拼的链都看得见, 写入体是变量、展开或条件表达式时也看得见它可能带哪些列。
// 看不见的只有类型被抹掉的地方 (any), 以及声明的类型比实际的值窄的写入体

/** @typedef {import('typescript').Type} Type */
/** @typedef {import('typescript').TypeChecker} TypeChecker */
/** @typedef {'insert' | 'update' | 'delete' | 'link'} KunWriteKind */
/** @typedef {{ models: string[], kinds?: KunWriteKind[], columns?: string[] }} KunWriteMatcher */

/** @type {(context: import('eslint').Rule.RuleContext) => any} */
export const kunTypeServices = (context) => {
  const services = context.sourceCode.parserServices
  if (!services?.program) {
    throw new Error(
      `${context.id} 需要类型信息 (parserOptions.projectService, 见 lint/kunTypeAware.mjs)`
    )
  }
  return services
}

/** @type {(type: Type) => Type[]} */
export const unionMembers = (type) => (type.isUnion() ? type.types : [type])

/** @type {(type: Type | undefined) => string | undefined} */
const literalOf = (type) => (type?.isStringLiteral() ? type.value : undefined)

// 查询集合的模型名
/** @type {(checker: TypeChecker, type: Type) => string | undefined} */
export const collectionModel = (checker, type) => {
  const property = checker.getPropertyOfType(type, 'modelName')
  return property && literalOf(checker.getTypeOfSymbol(property))
}

// 能写入的三种接收者各自的模型名
/** @type {(checker: TypeChecker, type: Type) => string | undefined} */
const writtenModel = (checker, type) => {
  const name = type.getSymbol()?.getName() ?? ''
  // RelationMutator<Contract, 模型, …>, 收窄之后是 FilteredRelationMutator 等
  if (name.endsWith('RelationMutator')) {
    return literalOf(checker.getTypeArguments(type)[1])
  }
  // SQL 构造器: TableProxy<Contract, 'public', 表, …>
  if (name === 'TableProxy') {
    return literalOf(checker.getTypeArguments(type)[2])
  }
  return collectionModel(checker, type)
}

/** @type {Record<string, KunWriteKind[]>} */
const WRITE_KINDS = {
  create: ['insert'],
  createAll: ['insert'],
  createAndCount: ['insert'],
  insert: ['insert'],
  updateFirst: ['update'],
  updateAll: ['update'],
  updateAndCount: ['update'],
  update: ['update'],
  upsert: ['insert', 'update'],
  deleteFirst: ['delete'],
  deleteAll: ['delete'],
  deleteAndCount: ['delete'],
  delete: ['delete'],
  connect: ['link'],
  disconnect: ['link']
}

/** @type {(node: any) => string | undefined} */
export const calledMethod = (node) => {
  if (node?.type !== 'CallExpression') {
    return undefined
  }
  const { callee } = node
  return callee.type !== 'MemberExpression'
    ? undefined
    : callee.computed
      ? callee.property.value
      : callee.property.name
}

const UNREADABLE = ts.TypeFlags.Any | ts.TypeFlags.Unknown
// { moemoepoint?: never }: 类型上写明了不会有这一列
const NEVER_WRITTEN = ts.TypeFlags.Never | ts.TypeFlags.Undefined

// 这个类型的写入体可能写到的列; 写入体是对象、对象的数组, 或返回对象的回调
// ((row, { fns }) => ({ … }))。undefined: 看不出写了哪些列
/** @type {(checker: TypeChecker, type: Type) => string[] | undefined} */
const columnsIn = (checker, type) => {
  const columns = []
  for (const member of unionMembers(type)) {
    if (member.flags & UNREADABLE || member.getStringIndexType()) {
      return undefined
    }
    const nested = member
      .getCallSignatures()
      .map((signature) => signature.getReturnType())
    if (checker.isArrayLikeType(member)) {
      nested.push(member.getNumberIndexType())
    }
    if (!nested.length) {
      columns.push(
        ...checker
          .getPropertiesOfType(member)
          .filter(
            (column) => !(checker.getTypeOfSymbol(column).flags & NEVER_WRITTEN)
          )
          .map((column) => column.getName())
      )
      continue
    }
    for (const inner of nested) {
      const found = columnsIn(checker, inner)
      if (!found) {
        return undefined
      }
      columns.push(...found)
    }
  }
  return columns
}

/** @type {(services: any, node: any, matcher: KunWriteMatcher) => boolean} */
export const isPrismaWrite = (services, node, { models, kinds, columns }) => {
  const method = calledMethod(node)
  const written = Object.hasOwn(WRITE_KINDS, method) ? WRITE_KINDS[method] : []
  const matched = kinds
    ? written.filter((kind) => kinds.includes(kind))
    : written
  if (!matched.length) {
    return false
  }
  const checker = services.program.getTypeChecker()
  const receiver = services.getTypeAtLocation(node.callee.object)
  if (
    !unionMembers(receiver).some((member) =>
      models.includes(writtenModel(checker, member))
    )
  ) {
    return false
  }
  if (!columns) {
    return true
  }
  const [payload] = node.arguments
  if (!payload || payload.type === 'SpreadElement') {
    return true
  }
  const type = services.getTypeAtLocation(payload)
  // upsert 的两份写入体分别在 create 与 update 里
  const bodies =
    method === 'upsert'
      ? matched.map((kind) => {
          const body = checker.getPropertyOfType(
            type,
            kind === 'insert' ? 'create' : 'update'
          )
          return body && checker.getTypeOfSymbol(body)
        })
      : [type]
  return bodies.some((body) => {
    const writtenColumns = body && columnsIn(checker, body)
    return (
      !writtenColumns ||
      columns.some((column) => writtenColumns.includes(column))
    )
  })
}

const walk = (node, visit) => {
  visit(node)
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent') {
      continue
    }
    for (const child of [value].flat()) {
      if (typeof child?.type === 'string') {
        walk(child, visit)
      }
    }
  }
}

// where 的实参用相等条件钉住了哪些列。两种写法: 对象 ({ name }), 与回调里第一个参数上的
// .eq / .in / .ilike(exactPattern(…)) (关系过滤的回调有自己的参数, 不算)
const pinnedColumns = (condition) => {
  if (condition?.type === 'ObjectExpression') {
    return condition.properties.map(({ key }) => key?.name ?? key?.value)
  }
  const [row] = condition?.params ?? []
  if (row?.type !== 'Identifier') {
    return []
  }
  const columns = []
  walk(condition.body, (node) => {
    const method = calledMethod(node)
    const field = method && node.callee.object
    if (
      field?.type === 'MemberExpression' &&
      field.object.name === row.name &&
      (['eq', 'in'].includes(method) ||
        (method === 'ilike' &&
          node.arguments[0]?.callee?.name === 'exactPattern'))
    ) {
      columns.push(field.property.name ?? field.property.value)
    }
  })
  return columns
}

// 与 node 同在一条链上的全部调用
const callsInChain = (node) => {
  let last = node
  while (
    last.parent.type === 'MemberExpression' &&
    last.parent.object === last &&
    last.parent.parent.type === 'CallExpression'
  ) {
    last = last.parent.parent
  }
  const calls = []
  for (let call = last; calledMethod(call); call = call.callee.object) {
    calls.push(call)
  }
  return calls
}

// 按 columns 里的列精确匹配去找 model 的行。链上另有 id 的相等条件时不算: 行由主键定位,
// 这几列只是附带的前置条件
/** @type {(services: any, node: any, matcher: { model: string, columns: string[] }) => boolean} */
export const isPrismaLookup = (services, node, { model, columns }) => {
  if (
    calledMethod(node) !== 'where' ||
    !pinnedColumns(node.arguments[0]).some((column) => columns.includes(column))
  ) {
    return false
  }
  const checker = services.program.getTypeChecker()
  return (
    collectionModel(checker, services.getTypeAtLocation(node.callee.object)) ===
      model &&
    !callsInChain(node).some(
      (call) =>
        calledMethod(call) === 'where' &&
        pinnedColumns(call.arguments[0]).includes('id')
    )
  )
}

// methods 的实参不带 brand 这个类型标记
/** @type {(services: any, node: any, matcher: { methods: string[], brand: string }) => boolean} */
export const isPatternMissing = (services, node, { methods, brand }) =>
  methods.includes(calledMethod(node)) &&
  node.arguments.length > 0 &&
  !unionMembers(services.getTypeAtLocation(node.arguments[0])).every((member) =>
    member.getProperty(brand)
  )

// 限了行数却没在同一条链上写排序
/** @type {(services: any, node: any) => boolean} */
export const isUnorderedLimit = (services, node) => {
  if (
    calledMethod(node) !== 'limit' ||
    callsInChain(node).some((call) => calledMethod(call) === 'orderBy')
  ) {
    return false
  }
  const checker = services.program.getTypeChecker()
  return unionMembers(services.getTypeAtLocation(node.callee.object)).some(
    (member) => collectionModel(checker, member)
  )
}

/**
 * @typedef {object} ContractModel
 * @property {Record<string, unknown>} fields
 * @property {Record<string, { nullable?: boolean, to: { model: string } }>} relations
 */

/** @type {Record<string, ContractModel> | undefined} */
let contractModels
/** @type {() => Record<string, ContractModel>} */
export const readContractModels = () => {
  contractModels ??= JSON.parse(
    readFileSync(
      new URL('../prisma/generated/contract.json', import.meta.url),
      'utf8'
    )
  ).domain.namespaces.public.models
  return contractModels
}
