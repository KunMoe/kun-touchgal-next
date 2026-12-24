import { SqlQueryError } from '@prisma/orm-family-sql/errors'
import { KunRowMissingError } from '~/server/db/rows'

// 应用层会翻成业务文案的三类已知违例: 唯一约束、外键、目标行不存在。
// 事务里的逐站点文案 (kunTx 的 violations) 与路由边界的通用兜底 (kunRoute) 共用这一份判据
export type KunViolation = 'unique' | 'foreignKey' | 'rowMissing'
export type KunViolationMap = Partial<Record<KunViolation, string>>

const BY_SQLSTATE: Readonly<Record<string, KunViolation>> = {
  '23505': 'unique',
  '23503': 'foreignKey'
}

// 只看类别, 不读约束名: 哪条约束由站点自己知道 (事务里只有一条唯一约束可能被撞上)
export const kunViolationOf = (error: unknown): KunViolation | undefined => {
  if (SqlQueryError.is(error)) {
    return error.sqlState === undefined
      ? undefined
      : BY_SQLSTATE[error.sqlState]
  }
  // 目标行不存在: kunExisting 套着的改 / 删命中 0 行, 或 firstOrThrow 没读到
  if (
    error instanceof KunRowMissingError ||
    (error instanceof Error &&
      'code' in error &&
      error.code === 'RUNTIME.NO_ROWS')
  ) {
    return 'rowMissing'
  }
  return undefined
}

// 表里没有的违例返回 undefined, 由调用方原样重抛
export const translateDbViolation = (
  error: unknown,
  map: KunViolationMap
): string | undefined => {
  const violation = kunViolationOf(error)
  return violation ? map[violation] : undefined
}
