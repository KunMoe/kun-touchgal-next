import {
  createDbDouble,
  createTxDouble
} from '~/prisma/__tests__/support/prismaDouble'
import type {
  DoubleRuntime,
  ModelCall,
  RawCall
} from '~/prisma/__tests__/support/prismaDouble'

// 记录型的 prisma 假对象: 逐条记下模型调用与原生 SQL, 按事务尝试分组, 并标出每次尝试是提交还是
// 回滚。命令测试据此断言「锁 → 清理 → 删除」的语句顺序, 不必逐个方法手写 mock。查询怎样还原成
// 普通对象见 prisma/__tests__/support/queryShape.ts。
//
// 读 (all / first / count / aggregate / groupBy / query) 是被测代码的输入, 必须先用 on / onRaw 配好,
// 没配就抛错: 默认回空会让守卫类用例在「行不存在」的分支上空转而照样通过。只为加锁的读
// (lockGameRows 一类, 不看结果) 不用配, 结果被用到时才抛错。
// 写只是输出, 没配时回一个中性值 (0 / {} / []) 并照常记录。
//
// 用法 (vi.mock 的工厂在导入阶段执行, 实例须经 vi.hoisted 提前建好):
//   const rec = await vi.hoisted(async () =>
//     (await import('~/server/db/__tests__/recordingTransaction')).recordingTransaction()
//   )
//   vi.mock('~/prisma/index', () => rec.module)

export interface RecordedStatement {
  // 模型调用是 'game_comment.deleteAndCount', 带行锁的读是 'game.all FOR NO KEY UPDATE';
  // 原生 SQL 是 'query: SELECT …' 或 'execute: UPDATE …'
  label: string
  // 模型调用还原出来的参数, 或原生 SQL 的参数表
  args: unknown
}

export interface RecordedAttempt {
  committed: boolean
  rolledBack: boolean
  options: unknown
  statements: RecordedStatement[]
}

type Handler = (args: any) => unknown
type RawHandler = (values: unknown[], sql: string) => unknown

const READ_METHODS = new Set([
  'all',
  'first',
  'firstOrThrow',
  'count',
  'aggregate',
  'groupBy'
])

export const recordingTransaction = () => {
  const attempts: RecordedAttempt[] = []
  // 事务之外的调用 (入口的预检、管理员查询等)
  const outside: RecordedStatement[] = []
  const handlers = new Map<string, Handler>()
  const rawHandlers: Array<{ pattern: RegExp; handler: RawHandler }> = []
  const beginFailures: unknown[] = []
  const commitFailures: unknown[] = []

  const runModel = (
    sink: RecordedStatement[],
    { model, method, args }: ModelCall
  ) => {
    const plain = `${model}.${method}`
    const label = args.lock ? `${plain} ${args.lock}` : plain
    sink.push({ label, args })
    const handler = handlers.get(label) ?? handlers.get(plain)
    if (handler) {
      return handler(args)
    }
    if (READ_METHODS.has(method) && !(args.lock && method === 'all')) {
      throw new Error(`recordingTransaction: 未配置读取 ${label}`)
    }
    return undefined
  }

  const runRaw = (
    sink: RecordedStatement[],
    { method, sql, values }: RawCall
  ) => {
    sink.push({ label: `${method}: ${sql}`, args: values })
    const matched = rawHandlers.find(({ pattern }) => pattern.test(sql))
    if (matched) {
      return matched.handler(values, sql)
    }
    if (method === 'query') {
      throw new Error(`recordingTransaction: 未配置查询 ${sql}`)
    }
    return undefined
  }

  const runtimeOn = (sink: () => RecordedStatement[]): DoubleRuntime => ({
    model: (call) => runModel(sink(), call),
    raw: (call) => runRaw(sink(), call)
  })

  const tx = createTxDouble(
    runtimeOn(() => {
      const current = attempts.at(-1)
      if (!current || current.committed || current.rolledBack) {
        throw new Error('recordingTransaction: 事务客户端在事务之外被使用')
      }
      return current.statements
    })
  )

  const prisma = createDbDouble(
    runtimeOn(() => outside),
    async (callback, options) => {
      if (beginFailures.length) {
        throw beginFailures.shift()
      }
      const attempt: RecordedAttempt = {
        committed: false,
        rolledBack: false,
        options,
        statements: []
      }
      attempts.push(attempt)
      try {
        const result = await callback(tx)
        if (commitFailures.length) {
          throw commitFailures.shift()
        }
        attempt.committed = true
        return result
      } catch (error) {
        attempt.rolledBack = true
        throw error
      }
    }
  )

  return {
    // 直接作为 vi.mock('~/prisma/index') 的工厂返回值
    module: { prisma },
    attempts,
    outside,
    // 配置某个模型方法的返回值; 传函数时按入参计算
    on(label: string, result: unknown) {
      handlers.set(
        label,
        typeof result === 'function' ? (result as Handler) : () => result
      )
    },
    // 配置原生 SQL 的返回值, 按展平后的 SQL 文本匹配; 后登记的优先, 与 on 的覆盖一致
    onRaw(pattern: RegExp, result: unknown) {
      rawHandlers.unshift({
        pattern,
        handler:
          typeof result === 'function' ? (result as RawHandler) : () => result
      })
    },
    // 让下一次事务在回调执行之前就抛错 (拿不到连接、开事务超时): 不产生尝试记录
    failNextBegin(error: unknown) {
      beginFailures.push(error)
    },
    // 让下一次事务在回调正常结束之后、提交时抛错 (结果不确定), 记为回滚
    failNextCommit(error: unknown) {
      commitFailures.push(error)
    },
    // 最近一次尝试的语句标签序列
    labels: () => (attempts.at(-1)?.statements ?? []).map((item) => item.label),
    // 最近一次尝试里某个标签的全部入参
    argsOf: (label: string) =>
      (attempts.at(-1)?.statements ?? [])
        .filter((item) => item.label === label)
        .map((item) => item.args),
    reset() {
      attempts.length = 0
      outside.length = 0
      handlers.clear()
      rawHandlers.length = 0
      beginFailures.length = 0
      commitFailures.length = 0
    }
  }
}

export type RecordingTransaction = ReturnType<typeof recordingTransaction>

// 按 id 升序逐行取锁的那条读应有的参数。锁的档位取自标签 ('game.all FOR NO KEY UPDATE')
export const lockingRead = (
  label: string,
  where: Record<string, unknown>,
  select: Record<string, true> = { id: true }
) => ({
  where,
  select,
  orderBy: [{ id: 'asc' }],
  lock: label.slice(label.indexOf('FOR '))
})
