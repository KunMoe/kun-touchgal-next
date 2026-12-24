// 「期望状态」与「库的实际状态」的两种比对, 纯函数:
// 1. db/objects.snapshot.sql —— Prisma schema 声明不了的库级对象: 函数、触发器、CHECK 约束、
//    视图, 以及部分索引、表达式索引与带非默认操作符类的索引
// 2. prisma db verify 报出的差异 (表、列与普通索引), 扣掉归第 1 条管的索引与 CHECK 约束:
//    schema 里没有它们, Prisma 8 一律报成「多余」

export type KunDbObjectKind =
  'function' | 'trigger' | 'index' | 'check' | 'view'

export interface KunDbObject {
  kind: KunDbObjectKind
  name: string
  definition: string
}

const KIND_ORDER: KunDbObjectKind[] = [
  'function',
  'trigger',
  'index',
  'check',
  'view'
]
const MARKER_PATTERN = /^-- (function|trigger|index|check|view): (.+)$/

const SNAPSHOT_HEADER = `-- 生成物, 不要手改。由 \`pnpm db:snapshot\` 从空库按序回放 db/migrations 后导出,
-- 只含 Prisma schema 声明不了的库级对象: 函数、触发器、CHECK 约束、视图, 以及部分索引、
-- 表达式索引与带非默认操作符类的索引。
-- 表、列与普通索引由 \`pnpm db:verify --prisma\` 对照 prisma/schema 比对。
-- \`pnpm db:verify\` 拿各环境的实际对象与本文件逐个比对, 它也是所装对象的版本标识。
`

const objectKey = (object: KunDbObject) => `${object.kind} ${object.name}`

const sortObjects = (objects: KunDbObject[]) =>
  [...objects].sort(
    (a, b) =>
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  )

export const kunRenderSnapshot = (objects: KunDbObject[]): string =>
  SNAPSHOT_HEADER +
  sortObjects(objects)
    .map(
      (object) =>
        `\n-- ${object.kind}: ${object.name}\n${object.definition.trim()};\n`
    )
    .join('')

export const kunParseSnapshot = (text: string): KunDbObject[] => {
  const objects: KunDbObject[] = []
  let current: { kind: KunDbObjectKind; name: string; lines: string[] } | null =
    null

  const flush = () => {
    if (current) {
      objects.push({
        kind: current.kind,
        name: current.name,
        definition: current.lines.join('\n').trim().replace(/;$/, '')
      })
    }
  }

  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const marker = MARKER_PATTERN.exec(line)
    if (marker) {
      flush()
      current = {
        kind: marker[1] as KunDbObjectKind,
        name: marker[2],
        lines: []
      }
    } else if (current) {
      current.lines.push(line)
    }
  }
  flush()

  return objects
}

// 多余的对象与缺失同样算不一致: 旧一代触发器残留并与新一代并存, 计数会翻倍
export const kunDiffObjects = (
  expected: KunDbObject[],
  actual: KunDbObject[]
): string[] => {
  const actualByKey = new Map(
    actual.map((object) => [objectKey(object), object.definition.trim()])
  )
  const expectedKeys = new Set(expected.map(objectKey))
  const problems: string[] = []

  for (const object of sortObjects(expected)) {
    const definition = actualByKey.get(objectKey(object))
    if (definition === undefined) {
      problems.push(`缺失 ${objectKey(object)}`)
    } else if (definition !== object.definition.trim()) {
      problems.push(`定义不同 ${objectKey(object)}`)
    }
  }
  for (const object of sortObjects(actual)) {
    if (!expectedKeys.has(objectKey(object))) {
      problems.push(`多余 ${objectKey(object)}`)
    }
  }

  return problems
}

// prisma db verify 报出的一处差异。只有 expected 是库里缺, 只有 actual 是库里多, 两个都有是对不上。
// path 形如 ['database', 'public', 'game', 'column:name']; 整张表缺失时只到表名
export interface KunPrismaIssue {
  path: string[]
  expected?: unknown
  actual?: unknown
}

// 归 db/objects.snapshot.sql 管的索引与 CHECK 约束在差异里的位置。索引名在 schema 内唯一, 只看末段;
// 约束名只在表内唯一, 要连表名一起看
const registeredPaths = (objects: KunDbObject[]) =>
  new Set(
    objects.flatMap(({ kind, name }) => {
      if (kind === 'index') {
        return [`index:${name}`]
      }
      if (kind === 'check') {
        const [table, constraint] = name.split('.')
        return [`${table}/check:${constraint}`]
      }
      return []
    })
  )

const isInside = (issue: KunPrismaIssue, outer: KunPrismaIssue) =>
  outer.path.length < issue.path.length &&
  outer.path.every((segment, index) => segment === issue.path[index])

// 扣掉上面那些「多余」的索引与约束, 并收起已经被外层说明的差异 (缺整张表时, 它的每一列、
// 每个索引也各报一条)。registered 取自被比对的那个库: 它们自己对不对由快照比对负责
export const kunFilterPrismaIssues = (
  issues: KunPrismaIssue[],
  registered: KunDbObject[]
): KunPrismaIssue[] => {
  const known = registeredPaths(registered)
  return issues.filter(
    (issue) =>
      !(
        issue.expected === undefined &&
        (known.has(issue.path.at(-1) ?? '') ||
          known.has(issue.path.slice(-2).join('/')))
      ) && !issues.some((outer) => isInside(issue, outer))
  )
}

// 种类与名字已经写在 path 里
const describeSide = (side: unknown) =>
  JSON.stringify(side, (key, value: unknown) =>
    key === 'nodeKind' || key === 'name' ? undefined : value
  )

export const kunDescribePrismaIssue = ({
  path,
  expected,
  actual
}: KunPrismaIssue): string => {
  const verdict =
    actual === undefined ? '缺失' : expected === undefined ? '多余' : '不同'
  const place = path.slice(2).join('/')
  if (path.length === 3) {
    return `${verdict} 表 ${place}`
  }
  const sides = [
    expected === undefined ? null : `应为 ${describeSide(expected)}`,
    actual === undefined ? null : `实际 ${describeSide(actual)}`
  ]
  return `${verdict} ${place}: ${sides.filter(Boolean).join(', ')}`
}

// schema 声明了而库里还没有的表和列。新代码一启动就要用它们, 所以必须由 pre 迁移建好,
// 不能留给 post
export const kunSelectMissingTablesAndColumns = (issues: KunPrismaIssue[]) =>
  issues.filter(
    ({ path, actual }) =>
      actual === undefined &&
      (path.length === 3 ||
        (path.length === 4 && path[3].startsWith('column:')))
  )

const quote = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`

// 让库对齐 schema 的语句里去掉「删掉归快照管的索引与约束」那几条, 剩下的才是 schema 的改动
export const kunDropSnapshotStatements = (
  statements: string[],
  registered: KunDbObject[]
): string[] => {
  const drops = new Set(
    registered.flatMap(({ kind, name }) => {
      if (kind === 'index') {
        return [`DROP INDEX "public".${quote(name)}`]
      }
      if (kind === 'check') {
        const [table, constraint] = name.split('.')
        return [
          `ALTER TABLE "public".${quote(table)} DROP CONSTRAINT ${quote(constraint)}`
        ]
      }
      return []
    })
  )
  return statements.filter((statement) => !drops.has(statement))
}
