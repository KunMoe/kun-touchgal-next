import postgres from '@prisma/orm-postgres/runtime'
import { AsyncIterableResult } from '@prisma/orm-postgres/components/runtime'
import { Collection, orm } from '@prisma/orm-postgres/orm-client'
import { kunContract } from '~/prisma/builder'
import { KUN_HIDDEN_COLUMNS } from '~/prisma/columnPolicy'
import { KunHiddenColumnError } from '~/prisma/hiddenColumnGuard'
import {
  columnTools,
  describeData,
  describePlan,
  describeState,
  kunModelNames
} from '~/prisma/__tests__/support/queryShape'
import type { CollectionState } from '@prisma/orm-postgres/orm-client'
import type { KunModel } from '~/prisma/builder'
import type { KunDb, KunTx } from '~/prisma/createClient'
import type {
  QueryShape,
  SqlShape
} from '~/prisma/__tests__/support/queryShape'

// ~/prisma/index 的替身: 查询照常由 Prisma 自己的 ORM 拼出来 (列名、关系名、投影写错一样会抛错),
// 到执行那一步不发 SQL, 把查询还原成普通对象 (约定见 queryShape.ts) 交给测试给的函数, 它的返回值就是
// 查询结果。编译出来的 SQL 不在这里管: 那一层用 sqlRecorder.ts 与真库的 *.db.test.ts。
//
// 用法 (vi.mock 的工厂先于模块体执行, 替身在工厂里动态导入):
//   vi.mock('~/prisma/index', async () =>
//     (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
//       game: { first: gameFirstMock, updateAndCount: gameUpdateMock },
//       query: queryMock,
//       transaction: transactionMock
//     })
//   )
//   transactionMock.mockImplementation(async (run) => run(txHandlers))
//
// 键是终结方法的名字, 收到的参数与该给的返回值:
//   all / first / firstOrThrow   { where, select, orderBy, … }        → 行的数组 / 行或 null
//   count                        { where }                            → 数字 (只数行数的 aggregate)
//   aggregate / groupBy          { where, aggregate, by }             → 一行 / 行的数组
//   create / createAll           { data, select }                     → 写入后的行
//   createAndCount               { data: [行], onConflict }           → 行数
//   updateFirst / deleteFirst    { where, data, select }              → 行或 null (套着 kunExisting 的会抛)
//   …All / …AndCount             同上                                 → 行的数组 / 行数
//   upsert                       { create, update, conflictOn }       → 行
//   forUpdate / forNoKeyUpdate / forKeyShare  带行锁的读, 没有它时落到 all / first
//   query / execute              { sql, values }                      → 行的数组 / 影响的行数
//   transaction                  (run, options): 调 run(事务里的替身表)
//
// 写入里只为「不把整行取回来」而写的 .select('id') 不出现在参数里; 选了别的列的照常列出。
//
// 没配置的方法一被调用就抛错。形状不对的返回值也抛错 (…AndCount 给了 { count } 之类), 免得夹具与真的
// 客户端对不上而用例照样通过。没给返回值的写入得到中性值 (0 / {} / []), 没给返回值的读取抛错

export type DoubleTerminal =
  | 'all'
  | 'first'
  | 'firstOrThrow'
  | 'count'
  | 'aggregate'
  | 'groupBy'
  | 'create'
  | 'createAll'
  | 'createAndCount'
  | 'updateFirst'
  | 'updateAll'
  | 'updateAndCount'
  | 'deleteFirst'
  | 'deleteAll'
  | 'deleteAndCount'
  | 'upsert'

export type DoubleLock =
  'forUpdate' | 'forNoKeyUpdate' | 'forShare' | 'forKeyShare'

export type DoubleArgs = QueryShape & Record<string, unknown>

export interface ModelCall {
  model: string
  method: DoubleTerminal
  // 读带着行锁时的强度; 参数里的 lock 是写成 SQL 的样子
  lock: DoubleLock | undefined
  args: DoubleArgs
}

export interface RawCall extends SqlShape {
  method: 'query' | 'execute'
}

// 替身背后的执行者。没配置时由它自己抛错
export interface DoubleRuntime {
  model(call: ModelCall): unknown
  raw(call: RawCall): unknown
}

const describeGot = (value: unknown) =>
  value === undefined ? 'undefined' : JSON.stringify(value)?.slice(0, 120)

const wrongShape = (label: string, wanted: string, got: unknown): never => {
  throw new Error(
    `prisma 替身: ${label} 要返回${wanted}, 收到 ${describeGot(got)}`
  )
}

const asRows = (label: string, value: unknown) =>
  Array.isArray(value) ? value : wrongShape(label, '行的数组', value)

const asRow = (label: string, value: unknown) =>
  typeof value === 'object' && !Array.isArray(value)
    ? value
    : wrongShape(label, '一行或 null', value)

const asCount = (label: string, value: unknown) =>
  value === undefined
    ? 0
    : typeof value === 'number'
      ? value
      : wrongShape(label, '行数', value)

// 只为加锁的读 (lockGameRows 一类) 不看结果, 夹具也就不必给。真去用它才抛错
const unusedRows = (label: string) =>
  new Proxy([], {
    get: (_rows, key) =>
      key === 'then'
        ? undefined
        : wrongShape(label, '行的数组 (结果被用到了)', undefined)
  })

const hiddenTables = new Set(Object.keys(KUN_HIDDEN_COLUMNS))

// prisma/hiddenColumnGuard.ts 看的是编译前的语法树, 走不到这里; 按查询状态做同一个判定
const assertNoWholeRow = (model: string, state: CollectionState) => {
  if (hiddenTables.has(model) && state.selectedFields === undefined) {
    throw new KunHiddenColumnError(model)
  }
  for (const { relatedModelName, nested, scalar, combine } of state.includes) {
    if (combine) {
      for (const branch of Object.values(combine)) {
        if (branch.kind === 'rows') {
          assertNoWholeRow(
            relatedModelName,
            (branch as { state: CollectionState }).state
          )
        }
      }
    } else if (!scalar) {
      assertNoWholeRow(relatedModelName, nested)
    }
  }
}

// 与真的结果一样是惰性的: await 或遍历它时才执行, 漏写 await 的调用在测试里同样不会发生
class LazyRows extends AsyncIterableResult<unknown> {
  readonly #load: () => Promise<unknown[]>
  #loaded: Promise<unknown[]> | undefined

  constructor(load: () => Promise<unknown[]>) {
    super(
      (async function* () {
        yield* await load()
      })()
    )
    this.#load = load
  }

  override toArray() {
    this.#loaded ??= this.#load()
    return this.#loaded
  }
}

const lazyRows = (load: () => Promise<unknown[]>) => new LazyRows(load)

interface AggregateCall {
  fn: string
  field?: string
}

// aggregate 回调的参数: a.count() / a.max('id')
const aggregateBuilder = new Proxy(
  {},
  {
    get: (_target, fn: string) => (field?: string) => ({
      fn,
      ...(field === undefined ? {} : { field })
    })
  }
)

const describeAggregates = (spec: Record<string, AggregateCall>) =>
  Object.fromEntries(
    Object.entries(spec).map(([name, { fn, field }]) => [
      name,
      { [fn]: field ?? true }
    ])
  )

type DescribeAggregate = (
  aggregates: typeof aggregateBuilder
) => Record<string, AggregateCall>

const WRITES: ReadonlySet<DoubleTerminal> = new Set<DoubleTerminal>([
  'create',
  'createAll',
  'updateFirst',
  'updateAll',
  'deleteFirst',
  'deleteAll',
  'upsert'
])

type CreateOptions = { onConflict?: string; conflictOn?: readonly string[] }

const Base = Collection as unknown as new (
  ctx: { runtime: DoubleRuntime },
  model: string,
  options: unknown
) => {
  readonly ctx: { runtime: DoubleRuntime }
  readonly modelName: string
  readonly state: CollectionState
  where(filter: unknown): DoubleCollection
}

class DoubleCollection extends Base {
  #run(method: DoubleTerminal, extra: Record<string, unknown> = {}) {
    const { select, ...shape } = describeState(this.modelName, this.state)
    const args = { ...shape, ...(select ? { select } : {}), ...extra }
    if (WRITES.has(method) && Object.keys(select ?? {}).join() === 'id') {
      delete args.select
    }
    return this.ctx.runtime.model({
      model: this.modelName,
      method,
      lock: this.state.locking?.at(-1)?.strength,
      args
    })
  }

  #label(method: string) {
    return `${this.modelName}.${method}`
  }

  #assertRowsReadable() {
    assertNoWholeRow(this.modelName, this.state)
  }

  #assertWriteHasCondition(method: string) {
    if (!this.state.whereAll && this.state.filters.length === 0) {
      throw new Error(
        `prisma 替身: ${this.#label(method)} 没有条件; 改全表要写 .where(all())`
      )
    }
  }

  #data(data: unknown): Record<string, unknown> {
    return describeData(
      typeof data === 'function'
        ? data(...columnTools(this as never))
        : (data as Record<string, unknown>)
    )
  }

  #first(args: unknown[]) {
    return args.length ? this.where(args[0]) : this
  }

  all() {
    this.#assertRowsReadable()
    return lazyRows(async () => {
      const rows = await this.#run('all')
      return rows === undefined && this.state.locking
        ? unusedRows(this.#label('all'))
        : asRows(this.#label('all'), rows)
    })
  }

  async first(...args: unknown[]) {
    const scoped = this.#first(args)
    scoped.#assertRowsReadable()
    return asRow(this.#label('first'), (await scoped.#run('first')) ?? null)
  }

  async firstOrThrow(...args: unknown[]) {
    const scoped = this.#first(args)
    scoped.#assertRowsReadable()
    const row = asRow(
      this.#label('firstOrThrow'),
      (await scoped.#run('firstOrThrow')) ?? null
    )
    if (row === null) {
      throw Object.assign(new Error('没有命中任何一行'), {
        code: 'RUNTIME.NO_ROWS'
      })
    }
    return row
  }

  async aggregate(describe: DescribeAggregate) {
    const spec = describe(aggregateBuilder)
    const names = Object.keys(spec)
    if (names.every((name) => spec[name].fn === 'count' && !spec[name].field)) {
      const total = await this.#run('count')
      return typeof total === 'number'
        ? Object.fromEntries(names.map((name) => [name, total]))
        : wrongShape(this.#label('count'), '行数', total)
    }
    return asRow(
      this.#label('aggregate'),
      await this.#run('aggregate', { aggregate: describeAggregates(spec) })
    )
  }

  groupBy(...by: string[]) {
    const run = async (describe: DescribeAggregate, having?: unknown) => {
      if (having !== undefined) {
        throw new Error('prisma 替身: 还不支持 groupBy().having()')
      }
      return asRows(
        this.#label('groupBy'),
        await this.#run('groupBy', {
          by,
          aggregate: describeAggregates(describe(aggregateBuilder))
        })
      )
    }
    return {
      aggregate: (describe: DescribeAggregate) => run(describe),
      having: (having: unknown) => ({
        aggregate: (describe: DescribeAggregate) => run(describe, having)
      })
    }
  }

  async create(data: Record<string, unknown>) {
    this.#assertRowsReadable()
    return (await this.#run('create', { data: this.#data(data) })) ?? {}
  }

  createAll(data: Record<string, unknown>[], options: CreateOptions = {}) {
    this.#assertRowsReadable()
    return lazyRows(async () =>
      data.length
        ? asRows(
            this.#label('createAll'),
            (await this.#run('createAll', {
              data: data.map((row) => this.#data(row)),
              ...options
            })) ?? []
          )
        : []
    )
  }

  async createAndCount(
    data: Record<string, unknown>[],
    options: CreateOptions = {}
  ) {
    return data.length
      ? asCount(
          this.#label('createAndCount'),
          await this.#run('createAndCount', {
            data: data.map((row) => this.#data(row)),
            ...options
          })
        )
      : 0
  }

  async updateFirst(data: unknown) {
    this.#assertWriteHasCondition('updateFirst')
    this.#assertRowsReadable()
    const row = await this.#run('updateFirst', { data: this.#data(data) })
    return asRow(this.#label('updateFirst'), row === undefined ? {} : row)
  }

  updateAll(data: unknown) {
    this.#assertWriteHasCondition('updateAll')
    this.#assertRowsReadable()
    return lazyRows(async () =>
      asRows(
        this.#label('updateAll'),
        (await this.#run('updateAll', { data: this.#data(data) })) ?? []
      )
    )
  }

  async updateAndCount(data: unknown) {
    this.#assertWriteHasCondition('updateAndCount')
    const values = this.#data(data)
    return Object.keys(values).length
      ? asCount(
          this.#label('updateAndCount'),
          await this.#run('updateAndCount', { data: values })
        )
      : 0
  }

  async deleteFirst() {
    this.#assertWriteHasCondition('deleteFirst')
    this.#assertRowsReadable()
    const row = await this.#run('deleteFirst')
    return asRow(this.#label('deleteFirst'), row === undefined ? {} : row)
  }

  deleteAll() {
    this.#assertWriteHasCondition('deleteAll')
    this.#assertRowsReadable()
    return lazyRows(async () =>
      asRows(this.#label('deleteAll'), (await this.#run('deleteAll')) ?? [])
    )
  }

  async deleteAndCount() {
    this.#assertWriteHasCondition('deleteAndCount')
    return asCount(
      this.#label('deleteAndCount'),
      await this.#run('deleteAndCount')
    )
  }

  async upsert({
    create,
    update,
    conflictOn
  }: {
    create: Record<string, unknown>
    update: Record<string, unknown>
    conflictOn?: unknown
  }) {
    this.#assertRowsReadable()
    return (
      (await this.#run('upsert', {
        create: this.#data(create),
        update: this.#data(update),
        ...(conflictOn === undefined ? {} : { conflictOn })
      })) ?? {}
    )
  }
}

// 不带连接的客户端: 只取它的构造面 (sql / raw / 枚举) 与执行上下文
const { context, sql, raw, toSql, fragment } = postgres({
  contract: kunContract
})

const collections = Object.fromEntries(
  kunModelNames.map((name) => [name, DoubleCollection])
)

// 事务里的客户端: 没有 connect / close / transaction, server/db/locks.ts 靠这一点认出顶层客户端
export const createTxDouble = (runtime: DoubleRuntime): KunTx =>
  ({
    sql,
    raw,
    toSql,
    fragment,
    orm: orm({
      runtime: runtime as never,
      context,
      collections: collections as never
    }),
    query: (plan: unknown) =>
      lazyRows(async () => {
        const call = describePlan(plan)
        return asRows(
          `query(${call.sql})`,
          await runtime.raw({ method: 'query', ...call })
        )
      }),
    execute: async (plan: unknown) => {
      const call = describePlan(plan)
      return {
        affectedRows: asCount(
          `execute(${call.sql})`,
          await runtime.raw({ method: 'execute', ...call })
        )
      }
    }
  }) as unknown as KunTx

type RunInTransaction = (
  run: (tx: KunTx) => Promise<unknown>,
  options?: unknown
) => Promise<unknown>

export const createDbDouble = (
  runtime: DoubleRuntime,
  transaction: RunInTransaction
): KunDb =>
  ({
    ...createTxDouble(runtime),
    transaction,
    connect: async () => {},
    close: async () => {}
  }) as unknown as KunDb

// ── 按表配置的替身 ──────────────────────────────────────────────────────────

type Handler = (...args: any[]) => unknown

export type ModelHandlers = Partial<
  Record<DoubleTerminal | DoubleLock, Handler>
>

export type TxHandlers = { [M in KunModel]?: ModelHandlers } & {
  query?: Handler
  execute?: Handler
}

export type PrismaHandlers = TxHandlers & {
  transaction?: Handler
  // 一次性脚本收尾时调的 closePrisma
  close?: Handler
}

const runtimeOf = (handlers: TxHandlers): DoubleRuntime => ({
  model({ model, method, lock, args }) {
    const table: ModelHandlers = handlers[model as KunModel] ?? {}
    const handler = (lock && table[lock]) ?? table[method]
    if (!handler) {
      const configured = Object.keys(table).join(', ') || '无'
      throw new Error(
        `prisma 替身: 没有配置 ${model}.${method}${lock ? ` (${lock})` : ''}, ` +
          `已配置: ${configured}`
      )
    }
    return handler(args)
  },
  raw({ method, sql: text, values }) {
    const handler = handlers[method]
    if (!handler) {
      throw new Error(`prisma 替身: 没有配置 ${method}: ${text}`)
    }
    return handler({ sql: text, values })
  }
})

// 同一张表上「按 id 取一行」与「按条件找第一行」都是 first, 要分开断言时按 where 分派给两个 mock
export const firstById =
  (byId: Handler, byCondition: Handler): Handler =>
  (args: DoubleArgs) =>
    typeof (args.where as { id?: unknown } | undefined)?.id === 'number'
      ? byId(args)
      : byCondition(args)

const txDoubles = new WeakMap<object, KunTx>()

// 直接把事务客户端当参数收的函数用它: adjustPoints(kunTxDouble({ user: { … } }), …)。
// 同一张表得到同一个替身
export const kunTxDouble = (handlers: TxHandlers): KunTx => {
  const known = txDoubles.get(handlers)
  if (known) {
    return known
  }
  const created = createTxDouble(runtimeOf(handlers))
  txDoubles.set(handlers, created)
  return created
}

export const kunPrismaDouble = (handlers: PrismaHandlers): KunDb =>
  createDbDouble(runtimeOf(handlers), async (run, options) => {
    if (!handlers.transaction) {
      throw new Error('prisma 替身: 没有配置 transaction')
    }
    const runWith = (tx: TxHandlers | KunTx) =>
      run('orm' in tx ? tx : kunTxDouble(tx))
    return options === undefined
      ? handlers.transaction(runWith)
      : handlers.transaction(runWith, options)
  })

export const prismaModule = (handlers: PrismaHandlers) => ({
  prisma: kunPrismaDouble(handlers),
  closePrisma: async () => handlers.close?.()
})
