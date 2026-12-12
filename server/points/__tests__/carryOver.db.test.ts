import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { POINT_LEDGER_REASON_LABEL } from '~/constants/points'
import {
  kunParseMigrationFile,
  kunSplitSqlStatements
} from '~/scripts/db/lib/migrationFiles'
import { dbContractUrl, openDbContract } from '~/server/db/__tests__/dbContract'

// 萌萌点流水的期初结转 (db/migrations/0032) 在真实 PostgreSQL 上的结果 (运行方式见
// server/db/__tests__/dbContract.ts)。迁移文件原样执行: 在一条连接的事务里造好用户与既有流水,
// 执行文件, 读流水, 最后回滚, 库里什么都不留。要两个会话的用例 (执行期间删号、锁的相容) 才提交
// 数据, 在 finally 里删掉。
// 钉住的是文件头写的承诺: 按差额补一行、对得上的不写、可以重复执行、重跑只补漂移、created 是
// UTC 墙钟不随会话时区、文件头的核对语句执行之后返回 0 行、执行期间删号报 23503、外键检查的
// FOR KEY SHARE 挡改名与 FOR UPDATE 不挡签到式的写

const FILE = '0032_point_ledger_carry_over.sql'
const CARRY_OVER = readFileSync(
  new URL(`../../../db/migrations/${FILE}`, import.meta.url),
  'utf8'
).replace(/\r\n/g, '\n')

// 文件头里「-- 核对」之后缩进的注释行原样取出来执行: 文件头的写法改了, 这里跟着验
const VERIFY = (() => {
  const lines = CARRY_OVER.split('\n')
  const start = lines.findIndex((line) => line.startsWith('-- 核对'))
  const body: string[] = []
  for (const line of start === -1 ? [] : lines.slice(start + 1)) {
    if (!line.startsWith('--   ')) {
      break
    }
    body.push(line.slice('--   '.length))
  }
  return body.join('\n')
})()

describe('期初结转迁移的文件', () => {
  it('是 post 阶段的事务文件, 只有一条语句 (一个快照), 等锁取默认值', () => {
    const parsed = kunParseMigrationFile(FILE, CARRY_OVER)
    if (typeof parsed === 'string') {
      throw new Error(parsed)
    }
    expect(parsed).toMatchObject({
      phase: 'post',
      mode: 'tx',
      lockTimeoutMs: 5000,
      statementTimeoutMs: null
    })
    expect(kunSplitSqlStatements(CARRY_OVER)).toHaveLength(1)
  })

  it('写的原因是登记过的 carry_over', () => {
    const [statement] = kunSplitSqlStatements(CARRY_OVER)
    const literals = [...statement.matchAll(/'([a-z_]+)'/g)].map(
      ([, literal]) => literal
    )
    expect(literals).toEqual(['carry_over'])
    expect(Object.hasOwn(POINT_LEDGER_REASON_LABEL, 'carry_over')).toBe(true)
  })

  it('文件头带着核对语句', () => {
    expect(VERIFY).toMatch(/^SELECT [\s\S]+;$/)
  })
})

describe.skipIf(!dbContractUrl)('期初结转迁移 (真库)', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let client: pg.Client
  // 两个会话的用例里的另一方 (删号、改名), 与只读的旁观者 (看执行迁移的会话是不是在等锁;
  // 开着事务的会话读 pg_stat_activity 只能看到事务开始时的快照, 不能由另一方兼任)
  let other: pg.Client
  let watcher: pg.Client

  beforeAll(async () => {
    // 只为入口的三道防线 (回环地址、库名、user 表为空); 下面的读写都走自己的连接
    prisma = await openDbContract()
    client = new pg.Client({ connectionString: dbContractUrl })
    other = new pg.Client({ connectionString: dbContractUrl })
    watcher = new pg.Client({ connectionString: dbContractUrl })
    await Promise.all([client.connect(), other.connect(), watcher.connect()])
  })

  afterAll(async () => {
    await Promise.all([client?.end(), other?.end(), watcher?.end()])
    await prisma?.$disconnect()
  })

  const newUser = async (moemoepoint: number, db: pg.Client = client) => {
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO "user" (name, email, password, moemoepoint, updated)
       VALUES ($1, $2, 'hash', $3, now()) RETURNING id`,
      [randomUUID().slice(0, 17), `${randomUUID()}@example.com`, moemoepoint]
    )
    return rows[0].id
  }

  const journal = (uid: number, delta: number, reason = 'check_in') =>
    client.query(
      `INSERT INTO point_ledger (user_id, delta, reason, created)
       VALUES ($1, $2, $3, now() AT TIME ZONE 'UTC')`,
      [uid, delta, reason]
    )

  // 迁移文件原样执行, 返回插入的行数
  const carryOver = async (db: pg.Client = client) =>
    (await db.query(CARRY_OVER)).rowCount

  const entriesOf = async (uid: number) =>
    (
      await client.query<{ delta: number; reason: string }>(
        'SELECT delta, reason FROM point_ledger WHERE user_id = $1 ORDER BY id',
        [uid]
      )
    ).rows

  const inRolledBackTx = async (body: () => Promise<void>) => {
    await client.query('BEGIN')
    try {
      await body()
    } finally {
      await client.query('ROLLBACK')
    }
  }

  it('按差额补一行, 对得上的不写; 第二次执行插入 0 行; 核对语句返回 0 行', async () => {
    await inRolledBackTx(async () => {
      const funded = await newUser(120)
      const zero = await newUser(0)
      const partial = await newUser(50)
      await journal(partial, 20)
      await journal(partial, 10, 'like_received')
      const matched = await newUser(15)
      await journal(matched, 15)
      const negative = await newUser(-18)
      // 余额被旧代码花光、新代码写过流水的: 差额为负
      const drained = await newUser(0)
      await journal(drained, 5)

      expect(await carryOver()).toBe(4)

      expect(await entriesOf(funded)).toEqual([
        { delta: 120, reason: 'carry_over' }
      ])
      expect(await entriesOf(zero)).toEqual([])
      expect(await entriesOf(partial)).toEqual([
        { delta: 20, reason: 'check_in' },
        { delta: 10, reason: 'like_received' },
        { delta: 20, reason: 'carry_over' }
      ])
      expect(await entriesOf(matched)).toEqual([
        { delta: 15, reason: 'check_in' }
      ])
      expect(await entriesOf(negative)).toEqual([
        { delta: -18, reason: 'carry_over' }
      ])
      expect(await entriesOf(drained)).toEqual([
        { delta: 5, reason: 'check_in' },
        { delta: -5, reason: 'carry_over' }
      ])

      // 按 user id 升序插入
      const { rows: order } = await client.query<{ user_id: number }>(
        `SELECT user_id FROM point_ledger WHERE reason = 'carry_over' ORDER BY id`
      )
      expect(order.map((row) => row.user_id)).toEqual(
        [funded, partial, negative, drained].sort((a, b) => a - b)
      )

      expect(await carryOver()).toBe(0)
      expect((await client.query(VERIFY)).rows).toEqual([])
    })
  })

  it('旧代码改了余额却没写流水 (回滚期间的漂移): 重跑只补漂移那一行', async () => {
    await inRolledBackTx(async () => {
      const uid = await newUser(100)
      expect(await carryOver()).toBe(1)

      await client.query(
        'UPDATE "user" SET moemoepoint = moemoepoint + 7 WHERE id = $1',
        [uid]
      )
      expect(await carryOver()).toBe(1)
      expect(await entriesOf(uid)).toEqual([
        { delta: 100, reason: 'carry_over' },
        { delta: 7, reason: 'carry_over' }
      ])
      expect((await client.query(VERIFY)).rows).toEqual([])
    })
  })

  it('created 是 UTC 墙钟, 不随会话时区 (挡住改回 CURRENT_TIMESTAMP)', async () => {
    await inRolledBackTx(async () => {
      await client.query(`SET LOCAL TIME ZONE 'Asia/Shanghai'`)
      const uid = await newUser(10)
      await carryOver()

      const { rows } = await client.query<{ utc: number; local: number }>(
        `SELECT
           abs(extract(epoch FROM (now() AT TIME ZONE 'UTC') - created))::float8 AS utc,
           abs(extract(epoch FROM localtimestamp - created))::float8 AS local
         FROM point_ledger WHERE user_id = $1`,
        [uid]
      )
      expect(rows).toHaveLength(1)
      expect(rows[0].utc).toBeLessThan(5)
      // 会话的墙钟比 UTC 快 8 小时: 时区确实生效了, 上面那条断言不是在 UTC 会话里空转
      expect(Math.abs(rows[0].local - 8 * 3600)).toBeLessThan(5)
    })
  })

  it('执行期间账号被删: 外键检查报 23503, 整条语句回滚', async () => {
    const uid = await newUser(10)
    try {
      await other.query('BEGIN')
      await other.query('DELETE FROM "user" WHERE id = $1', [uid])

      await client.query('BEGIN')
      const {
        rows: [{ pid }]
      } = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
      // 快照里删号还没提交, 这一行照算; 外键检查对它取 FOR KEY SHARE 时等删号的行锁
      const running = carryOver().then(
        () => null,
        (error: unknown) => error
      )
      for (let i = 0; ; i++) {
        const { rows } = await watcher.query<{ wait: string | null }>(
          'SELECT wait_event_type AS wait FROM pg_stat_activity WHERE pid = $1',
          [pid]
        )
        if (rows[0]?.wait === 'Lock') {
          break
        }
        if (i >= 200) {
          throw new Error('期初结转没有等删号的行锁')
        }
        await new Promise((resolve) => setTimeout(resolve, 25))
      }
      await other.query('COMMIT')

      expect(await running).toMatchObject({ code: '23503' })
      await client.query('ROLLBACK')
      expect(await entriesOf(uid)).toEqual([])
    } finally {
      await other.query('ROLLBACK').catch(() => undefined)
      await client.query('ROLLBACK').catch(() => undefined)
      await client.query('DELETE FROM "user" WHERE id = $1', [uid])
    }
  })

  it('提交之前: 挡改名、换邮箱与 FOR UPDATE, 不挡签到与登录的写', async () => {
    const uid = await newUser(10)
    // 另一方在自己的事务里试, 每条之后回滚; 等不到锁按 200ms 失败
    const attempt = async (sql: string) => {
      await other.query('BEGIN')
      try {
        await other.query(`SET LOCAL lock_timeout = '200ms'`)
        await other.query(sql, [uid])
        return 'ok'
      } catch (error) {
        return (error as { code?: string }).code
      } finally {
        await other.query('ROLLBACK')
      }
    }
    try {
      await client.query('BEGIN')
      expect(await carryOver()).toBe(1)

      expect(
        await attempt(
          'UPDATE "user" SET daily_check_in = 1, moemoepoint = moemoepoint + 3 WHERE id = $1'
        )
      ).toBe('ok')
      expect(
        await attempt(`UPDATE "user" SET last_login_time = 'now' WHERE id = $1`)
      ).toBe('ok')
      // 55P03: lock_not_available
      expect(
        await attempt(`UPDATE "user" SET name = 'renamed' WHERE id = $1`)
      ).toBe('55P03')
      expect(
        await attempt(
          `UPDATE "user" SET email = 'renamed@example.com' WHERE id = $1`
        )
      ).toBe('55P03')
      expect(
        await attempt('SELECT id FROM "user" WHERE id = $1 FOR UPDATE')
      ).toBe('55P03')
    } finally {
      await client.query('ROLLBACK')
      await client.query('DELETE FROM "user" WHERE id = $1', [uid])
    }
  })
})
