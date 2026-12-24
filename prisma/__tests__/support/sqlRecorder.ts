import pg from 'pg'
import { createKunPrismaClient } from '~/prisma/createClient'
import { withStatementNames } from '~/prisma/pgClient'

// 编译契约测试的录制客户端: 真实的 Prisma 客户端 (编译器、参数编码、结果解码、错误映射),
// 底下是一个不开 socket 的 pg.Pool 子类, 逐条记下驱动发出的 SQL、参数与语句名。
//
// 守护的是「这段代码依赖编译器的哪个输出」: mock 掉 ~/prisma/index 的单测 (prismaDouble.ts) 只锁得住
// 查询的意思, 锁不住 Prisma 据此发出的 SQL, 也锁不住 pg 的错误被映射成什么。
// 它不连库, 证明不了库拿到这条 SQL 之后怎么执行 (行锁、并发下的重新求值),
// 那一层由 *.db.test.ts 在真 PostgreSQL 上守护。
//
// 用法 (vi.mock 的工厂在导入阶段执行, 实例须经 vi.hoisted 提前建好):
//   const recorder = await vi.hoisted(async () =>
//     (await import('~/prisma/__tests__/support/sqlRecorder')).createSqlRecorder()
//   )
//   vi.mock('~/prisma/index', () => recorder.module)
//
// 预置结果只用来把被测代码送上要观察的那条路径 (窄 select 的一行、命中 0 行、驱动报错);
// 业务行为的测试仍用 vi.mock 的惯例或 server/db/__tests__/recordingTransaction.ts。

export interface RecordedStatement {
  // 驱动发出的原文, 不做空白折叠 (语句名由它派生)
  sql: string
  values: unknown[]
  name: string | undefined
  // 0 是自动提交; 每个事务一个编号, 从 1 起, 事务里的语句连同 BEGIN / COMMIT 都带着它
  transactionId: number
  // 发出时有没有已开始、未结束的事务: BEGIN 本身为 false, COMMIT / ROLLBACK 为 true
  inTransaction: boolean
}

// pg 的 DatabaseError 上驱动会读的字段
export interface PgErrorFields {
  severity: string
  code: string
  message: string
  detail?: string
  hint?: string
  where?: string
  schema?: string
  table?: string
  column?: string
  constraint?: string
}

type CannedResult =
  | { rows?: Record<string, unknown>[]; rowCount?: number }
  | { error: PgErrorFields }

interface DriverQuery {
  text: string
  values?: unknown[]
  name?: string
}

type Run = (
  connection: object,
  query: DriverQuery | string
) => Promise<{ rows: Record<string, string | null>[]; rowCount: number }>

// 预置行里的 JSON 值 (jsonb 列, 以及 include 进来的关系)。光看 JS 值分不出数组是 PG 数组还是 JSON
const JSON_VALUE = Symbol('sqlRecorder.json')
export const jsonbValue = (value: unknown) => ({ [JSON_VALUE]: value })

const arrayElement = (value: unknown) =>
  value === null ? 'NULL' : JSON.stringify(serverText(value))

// 驱动让 pg 原样交出服务端的文本, 由 Prisma 按列的类型解码; 预置行按那个样子回放
const serverText = (value: unknown): string | null => {
  if (value === null) {
    return null
  }
  if (value instanceof Date) {
    return value.toISOString().replace('T', ' ').replace('Z', '')
  }
  if (Array.isArray(value)) {
    return `{${value.map(arrayElement).join(',')}}`
  }
  if (typeof value === 'object' && JSON_VALUE in value) {
    return JSON.stringify(value[JSON_VALUE])
  }
  switch (typeof value) {
    case 'boolean':
      return value ? 't' : 'f'
    case 'number':
    case 'bigint':
    case 'string':
      return String(value)
    default:
      throw new Error(`sqlRecorder: 预置行里有不支持的值 ${String(value)}`)
  }
}

const toDriverResult = (
  rows: Record<string, unknown>[],
  rowCount?: number
) => ({
  rows: rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([name, value]) => [name, serverText(value)])
    )
  ),
  rowCount: rowCount ?? rows.length
})

const AGGREGATE = String.raw`(count|sum|avg|min|max)\([^()]*\) AS "(\w+)"`
const AGGREGATE_ONLY = new RegExp(`^SELECT (?:${AGGREGATE}(?:, )?)+ FROM `, 'i')

// 没有分组的聚合恒有一行: 空集上计数是 0, 其余是 NULL
const emptyAggregate = (sql: string) =>
  AGGREGATE_ONLY.test(sql) && !/ GROUP BY /.test(sql)
    ? Object.fromEntries(
        [...sql.matchAll(new RegExp(AGGREGATE, 'gi'))].map(([, fn, name]) => [
          name,
          fn.toLowerCase() === 'count' ? 0 : null
        ])
      )
    : undefined

// INSERT … RETURNING 写成了就一定有行 (没有的话 create 抛错)。这里不认识列的类型, 各列都给 NULL;
// 要用到其中的值就预置那一行
const insertedRow = (sql: string) => {
  const returning = /^INSERT .* RETURNING (.+)$/.exec(sql)?.[1]
  return (
    returning &&
    Object.fromEntries(
      returning.split(', ').map((column) => [column.split('"').at(-2), null])
    )
  )
}

// 没有预置时: 读回空集 (聚合与 INSERT … RETURNING 各回一行), 写报告影响 1 行。带 RETURNING 的
// UPDATE / DELETE 拿不到行, 即命中 0 行, 要走通就得预置那一行
const defaultResult = (sql: string) => {
  const row = emptyAggregate(sql) ?? insertedRow(sql)
  if (row) {
    return toDriverResult([row])
  }
  return toDriverResult([], /^(SELECT|WITH)\b/i.test(sql) ? 0 : 1)
}

const toDatabaseError = (fields: PgErrorFields) =>
  Object.assign(
    new pg.DatabaseError(fields.message, fields.message.length, 'error'),
    fields
  )

const createRecordingPool = (run: Run) => {
  class RecordingConnection {
    query(query: unknown, ..._rest: unknown[]) {
      return run(this, query as DriverQuery | string)
    }

    release() {}

    on() {
      return this
    }

    removeListener() {
      return this
    }
  }
  const NamedConnection = withStatementNames(RecordingConnection)

  return new (class extends pg.Pool {
    // 只有一条连接也够用: 录制的语句当场就有结果, 事务由 run 按连接分辨, 所以每次给一条新的
    override connect(): any {
      return Promise.resolve(new NamedConnection())
    }

    // 驱动不经它发语句。哪天改走这里, 录制就会漏掉
    override query(): any {
      throw new Error('sqlRecorder: 语句没有经 connect() 取出的连接发出')
    }
  })({
    // 这个地址上没有监听者: connect 被覆盖, 正常情况下根本不会去连
    connectionString: 'postgresql://recorder@127.0.0.1:1/recorder'
  })
}

// 驱动自己的簿记: 取连接时设一次 DateStyle, 空闲过的连接先发一条空语句探活。与被测代码无关, 不录
const isHousekeeping = (sql: string) =>
  sql === '' || /^SELECT set_config\(\$1, \$2, false\)$/.test(sql)

export const createSqlRecorder = () => {
  let statements: RecordedStatement[] = []
  let transactionSeq = 0
  const replies: Array<{ pattern: RegExp; results: CannedResult[] }> = []
  const openTransactions = new Map<object, number>()

  const run: Run = async (connection, query) => {
    const { text, values, name }: DriverQuery =
      typeof query === 'string' ? { text: query } : query
    if (isHousekeeping(text)) {
      return toDriverResult([])
    }

    const inTransaction = openTransactions.has(connection)
    if (text.startsWith('BEGIN')) {
      openTransactions.set(connection, ++transactionSeq)
    }
    statements.push({
      sql: text,
      values: [...(values ?? [])],
      name,
      transactionId: openTransactions.get(connection) ?? 0,
      inTransaction
    })
    if (text === 'COMMIT' || text === 'ROLLBACK') {
      openTransactions.delete(connection)
    }

    const collapsed = text.replace(/\s+/g, ' ').trim()
    const canned = replies
      .find(({ pattern, results }) => results.length && pattern.test(collapsed))
      ?.results.shift()
    if (!canned) {
      return defaultResult(collapsed)
    }
    if ('error' in canned) {
      throw toDatabaseError(canned.error)
    }
    return toDriverResult(canned.rows ?? [], canned.rowCount)
  }

  const prisma = createKunPrismaClient(createRecordingPool(run))

  return {
    prisma,

    // ~/prisma/index 的替身: 导出与真模块逐项对应 (少一项过不了类型检查)
    module: {
      prisma,
      closePrisma: async () => {}
    } satisfies typeof import('~/prisma/index'),

    // 给匹配到的语句预置结果。pattern 对折叠空白后的 SQL 求值; 同一个 pattern 的多个结果
    // 按先后各用一次, 用完之后回到默认
    reply(pattern: RegExp, ...results: CannedResult[]) {
      replies.push({ pattern, results })
    },

    // 取走自上次 take / reset 以来录到的语句。一条都没有就抛错: 驱动换了发送路径、
    // 或被测代码根本没走到 Prisma 时, 断言不能在空数组上空转而照样通过
    take() {
      if (statements.length === 0) {
        throw new Error('sqlRecorder: 没有录到任何语句')
      }
      const taken = statements
      statements = []
      return taken
    },

    reset() {
      statements = []
      replies.length = 0
      openTransactions.clear()
    }
  }
}
