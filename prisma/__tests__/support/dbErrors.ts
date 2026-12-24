import { SqlQueryError } from '@prisma/orm-family-sql/errors'

// 库报错传到应用里的样子, 给 mock 掉 ~/prisma/index 的测试当「这条语句失败了」用。真的客户端把
// PostgreSQL 的哪个错误包成什么, 由 prisma/__tests__/error-contract.test.ts 守护

interface DbErrorFields {
  constraint?: string
  table?: string
  column?: string
  detail?: string
}

export const dbError = (
  sqlState: string,
  message = `SQLSTATE ${sqlState}`,
  fields: DbErrorFields = {}
) => new SqlQueryError(message, { sqlState, ...fields })

export const uniqueViolation = (fields?: DbErrorFields) =>
  dbError('23505', 'duplicate key value violates unique constraint', fields)

export const foreignKeyViolation = (fields?: DbErrorFields) =>
  dbError('23503', 'violates foreign key constraint', fields)

// 死锁与序列化失败: 事务已经被库回滚, 整个重放是安全的 (server/db/txErrors.ts)
export const deadlockDetected = () => dbError('40P01', 'deadlock detected')

export const serializationFailure = () =>
  dbError('40001', 'could not serialize access due to concurrent update')

// 事务跑过了时限 (kunTx 的 timeout), Prisma 自己抛的
export const transactionTimeout = () =>
  Object.assign(new Error('Transaction exceeded its timeout'), {
    code: 'RUNTIME.TRANSACTION_TIMEOUT'
  })
