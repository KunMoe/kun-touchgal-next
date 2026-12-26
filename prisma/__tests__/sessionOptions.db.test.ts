import { randomUUID } from 'crypto'
import { createRequire } from 'module'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { kunSql } from '~/prisma/builder'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract
} from '~/server/db/__tests__/dbContract'

// ecosystem.config.cjs 给在线进程注入的 PGOPTIONS 在真库上的效果 (运行方式见
// server/db/__tests__/dbContract.ts)。它要经过三方才成立: pg 驱动读这个变量、库认得这些参数、
// 事务超时是断开连接 (Prisma)。升级其中哪一个之后不成立了, 线上看不出来, 只是等锁的后端越攒越多

const { apps } = createRequire(import.meta.url)(
  '../../ecosystem.config.cjs'
) as { apps: { env: { PGOPTIONS: string; KUN_ENABLE_CRON: string } }[] }
// web 的那一份: 共用的参数之外还带语句时限
const web = apps.find((app) => app.env.KUN_ENABLE_CRON === 'false')!

describe.skipIf(!dbContractUrl)('PGOPTIONS on real PostgreSQL', () => {
  const original = process.env.PGOPTIONS
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let kunTx: typeof import('~/server/db/tx').kunTx
  let holder: pg.Client
  let observer: pg.Client

  beforeAll(async () => {
    // 驱动在建连接时才读
    process.env.PGOPTIONS = web.env.PGOPTIONS
    prisma = await openDbContract()
    ;({ kunTx } = await import('~/server/db/tx'))
    holder = new pg.Client({ connectionString: dbContractUrl })
    observer = new pg.Client({ connectionString: dbContractUrl })
    await Promise.all([holder.connect(), observer.connect()])
  })

  afterAll(async () => {
    await Promise.all([holder?.end(), observer?.end()])
    await closeDbContract()
    if (original === undefined) {
      delete process.env.PGOPTIONS
    } else {
      process.env.PGOPTIONS = original
    }
  })

  it('应用连接池里的连接带着这几个参数', async () => {
    const [row] = await prisma.query(
      kunSql`
        SELECT current_setting('client_connection_check_interval') AS check_interval,
          current_setting('jit') AS jit,
          current_setting('statement_timeout') AS statement_timeout
      `
        .returnsRow({
          check_interval: 'pg/text@1',
          jit: 'pg/text@1',
          statement_timeout: 'pg/text@1'
        })
        .build()
    )
    expect(row).toEqual({
      check_interval: '2s',
      jit: 'off',
      statement_timeout: '30s'
    })
  })

  it('事务超时之后, 库端等锁的后端随之退出, 不等到锁放开', async () => {
    const { rows } = await holder.query<{ pid: number }>(
      'SELECT pg_backend_pid() AS pid'
    )
    const blockedCount = async () => {
      const result = await observer.query(
        `SELECT 1 FROM pg_stat_activity
         WHERE datname = current_database()
           AND $1::int = ANY(pg_blocking_pids(pid))`,
        [rows[0].pid]
      )
      return result.rowCount
    }

    const { id } = await prisma.orm.public.user.select('id').create({
      name: randomUUID().slice(0, 17),
      email: `${randomUUID()}@example.com`,
      password: 'hash'
    })
    try {
      await holder.query('BEGIN')
      await holder.query('SELECT 1 FROM "user" WHERE id = $1 FOR UPDATE', [id])

      await expect(
        kunTx(
          'contract',
          async ({ tx }) => {
            await tx.orm.public.user
              .where({ id })
              .select('id')
              .updateFirst({ bio: 'written' })
          },
          { timeout: 500 }
        )
      ).rejects.toThrow('exceeded its timeout')

      // 客户端已经放手, 库端那条后端还在等: 没有这一步, 下面的 0 可能只是它从没等过
      expect(await blockedCount()).toBe(1)
      // 锁一直没放。检查间隔 2 秒, 多留 2 秒余量
      await expect.poll(blockedCount, { timeout: 4000, interval: 100 }).toBe(0)
    } finally {
      await holder.query('ROLLBACK')
      await prisma.orm.public.user.where({ id }).deleteAndCount()
    }
  }, 10_000)
})
