import type { AggregateBuilder } from '@prisma/orm-postgres/orm-client'
import type { KunContract } from '~/prisma/createClient'

// 按唯一键改 / 删一行时, 这一行必须还在。updateFirst / deleteFirst 命中 0 行返回 null 而不抛错,
// 不看返回值就会带着「什么都没改」接着往下写; 套上它, 行不在即抛错, 事务随之回滚。
// server/db/violations.ts 把它归为 rowMissing, 站点可以在 kunTx 的 violations 里给文案
export class KunRowMissingError extends Error {
  constructor() {
    super('要改动的行不存在')
    this.name = 'KunRowMissingError'
  }
}

export const kunExisting = <T>(row: T | null): T => {
  if (row === null) {
    throw new KunRowMissingError()
  }
  return row
}

// 数集合里有多少行: kunCount(prisma.orm.public.game.where({ status: 0 }))
interface Countable {
  aggregate(
    select: (
      aggregate: Pick<AggregateBuilder<KunContract, never>, 'count'>
    ) => { total: ReturnType<AggregateBuilder<KunContract, never>['count']> }
  ): Promise<{ total: number }>
}

export const kunCount = async (rows: Countable): Promise<number> =>
  (await rows.aggregate((aggregate) => ({ total: aggregate.count() }))).total
