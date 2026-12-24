import postgres from '@prisma/orm-postgres/runtime'
import { kunContract } from '~/prisma/builder'
import { kunHiddenColumnGuard } from '~/prisma/hiddenColumnGuard'
import { kunOffsetPageLookup } from '~/prisma/offsetPageLookup'
import type { PostgresQueryMembers } from '@prisma/orm-postgres/runtime'
import type { Contract } from '~/prisma/generated/contract.d'
import type pg from 'pg'

export type { Contract as KunContract }

// 事务的时限 (毫秒)。Prisma 8 默认不限时; 这里沿用原来的 5 秒, 要更久的事务在 kunTx 的选项里写
export const KUN_TX_TIMEOUT_MS = 5000

// 全仓唯一构造 Prisma 客户端的地方。本模块不读环境变量、不建连接池: 应用的单例
// (prisma/index.ts) 与编译契约测试的录制客户端 (prisma/__tests__/support/sqlRecorder.ts)
// 各自把池交进来, 选项只在这里写一次, 测试录到的 SQL 才与线上同源。
// 库的结构由 db/migrations 管, 库里没有 Prisma 的契约签名表, 所以关掉首次查询时的签名核对;
// 库与 schema 是否一致由 pnpm db:verify 查
export const createKunPrismaClient = (pool: pg.Pool) =>
  postgres({
    contract: kunContract,
    pg: pool,
    verifyContractSignature: false,
    middleware: [kunHiddenColumnGuard, kunOffsetPageLookup],
    transactionOptions: { timeout: KUN_TX_TIMEOUT_MS }
  })

export type KunDb = ReturnType<typeof createKunPrismaClient>

// 顶层客户端与事务客户端共有的查询面 (orm / sql / raw / query / execute / prepare)。需要
// 「顶层客户端或事务」的 helper 参数一律写 KunTx; 只许发在事务里的语句由 server/db/locks.ts 的
// assertInteractiveTx 在运行时把关
export type KunTx = PostgresQueryMembers<Contract>
