import { SqlQueryError } from '@prisma/orm-family-sql/errors'

// 纯模块, 不 import prisma 客户端: 事务执行器与各处重试循环共用这份判据。测试里整模块 mock
// ~/prisma/index 的工厂大多不带它, 执行器若从那里取, 一访问就抛错

// 40001 序列化失败, 40P01 死锁: 库已经回滚了这个事务, 从头重放是安全的
const CONFLICT_STATES: ReadonlySet<string> = new Set(['40001', '40P01'])

const isConflict = (error: unknown) =>
  SqlQueryError.is(error) && CONFLICT_STATES.has(error.sqlState ?? '')

// 冲突发生在某条语句上时, 事务抛出的就是那条语句的 SqlQueryError; 发生在 COMMIT 上时它是
// RUNTIME.TRANSACTION_COMMIT_FAILED 的 cause
export const isPrismaTransactionConflict = (error: unknown) =>
  isConflict(error) ||
  (error instanceof Error &&
    'code' in error &&
    error.code === 'RUNTIME.TRANSACTION_COMMIT_FAILED' &&
    isConflict(error.cause))
