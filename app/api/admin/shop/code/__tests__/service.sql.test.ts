import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { insertedRows } from '~/prisma/__tests__/support/sqlInsert'
import {
  dataStatements,
  expectSameClientTransaction
} from '~/prisma/__tests__/support/sqlShape'
import type { RecordedStatement } from '~/prisma/__tests__/support/sqlRecorder'

// 码池的导入与清理依赖的编译器输出, 不连库。
// - 清理: 一条平铺 WHERE 的 DELETE。碰上购买正在认领的那一行时, 库等它提交之后只对「目标表这一行」
//   按这条语句自己的 WHERE 复检, claimed_at 已写上就跳过; 条件编译进子查询的话复检用语句开始时的
//   快照, 会去删刚卖出的码 (订单对它是 RESTRICT, 整条语句报错)。卖出的码永不删除。
// - 导入: 一条 INSERT … ON CONFLICT DO NOTHING, 行按解析器排好的升序: 两次有交集的导入以同样的
//   顺序碰唯一索引, 不会互等 (LOCK_PROTOCOL 规则 G)
// 库拿到这些语句之后在并发下怎么执行, 要由真库用例守护 (见回报)

const recorder = await vi.hoisted(async () =>
  (await import('~/prisma/__tests__/support/sqlRecorder')).createSqlRecorder()
)

vi.mock('~/prisma/index', () => recorder.module)

import {
  clearShopCodes,
  importShopCodes
} from '~/app/api/admin/shop/code/service'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

const admin = kunTestActor({ uid: 1, role: 4, name: 'root' })

// 站点时间 2026-12-12 11:04:05.678 (UTC+8)
const NOW = new Date('2026-12-12T03:04:05.678Z')

const collapse = (sql: string) => sql.replace(/\s+/g, ' ').trim()

// 带引号的标识符换成占位, 关键字检查才不会被列名误伤
const withoutIdentifiers = (sql: string) => sql.replace(/"(?:[^"]|"")*"/g, '""')

const onlyDelete = (statements: RecordedStatement[]) => {
  const deletes = statements.filter(({ sql }) =>
    /^DELETE FROM "public"\."shop_code"/.test(collapse(sql))
  )
  expect(deletes, '应当恰好一条对 shop_code 的 DELETE').toHaveLength(1)
  const sql = collapse(deletes[0].sql)
  const where = sql.slice(sql.indexOf(' WHERE ') + ' WHERE '.length)
  // 条件只能是这一行自己的列, 不能有子查询、连接或 CTE
  expect(withoutIdentifiers(where)).not.toMatch(
    /\b(SELECT|EXISTS|JOIN|WITH|FROM|USING)\b/i
  )
  // 不用库的时钟
  expect(sql).not.toMatch(/now\(\)|CURRENT_TIMESTAMP|LOCALTIMESTAMP/i)
  const conjuncts = where
    .replace(/^\((.*)\)$/, '$1')
    .split(' AND ')
    .map((conjunct) => conjunct.trim())
  return { statement: deletes[0], conjuncts }
}

const valueOf = (statement: RecordedStatement, placeholder: string) =>
  statement.values[Number(placeholder.slice(1)) - 1]

beforeEach(() => {
  recorder.reset()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  recorder.reply(/^SELECT .* FROM "public"\."shop_offer"/, {
    rows: [{ id: 7, title: '月卡' }]
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('clearShopCodes 发出的 SQL', () => {
  it('scope=expired: 一条平铺的 DELETE, 限定这个商品、未卖出、有效期不晚于绑定的 JS 时刻', async () => {
    recorder.reply(/^DELETE FROM "public"\."shop_code"/, { rowCount: 4 })

    await expect(
      clearShopCodes({ offerId: 7, scope: 'expired' }, admin)
    ).resolves.toEqual({ deleted: 4 })

    const statements = recorder.take()
    expectSameClientTransaction(statements, [
      /^SELECT .* FROM "public"\."shop_offer"/,
      /^DELETE FROM "public"\."shop_code"/,
      /^INSERT INTO "public"\."admin_log"/
    ])
    const { statement, conjuncts } = onlyDelete(statements)
    expect(conjuncts).toHaveLength(3)
    const offer = conjuncts.find((c) =>
      /^"public"\."shop_code"\."offer_id" = \$\d+$/.test(c)
    )
    const expiry = conjuncts.find((c) =>
      /^"public"\."shop_code"\."expires_at" <= \$\d+$/.test(c)
    )
    expect(conjuncts).toContain('"public"."shop_code"."claimed_at" IS NULL')
    expect(offer).toBeDefined()
    expect(expiry).toBeDefined()
    expect(valueOf(statement, offer!.split(' = ')[1])).toBe(7)
    // 无时区列上的 UTC 墙钟, 由 adapter 从 JS 的 Date 编码
    expect(valueOf(statement, expiry!.split(' <= ')[1])).toBe(
      '2026-12-12 03:04:05.678'
    )
  })

  it('scope=all: 只限定这个商品与未卖出, 不看有效期', async () => {
    recorder.reply(/^DELETE FROM "public"\."shop_code"/, { rowCount: 9 })

    await expect(
      clearShopCodes({ offerId: 7, scope: 'all' }, admin)
    ).resolves.toEqual({ deleted: 9 })

    const { statement, conjuncts } = onlyDelete(recorder.take())
    expect(conjuncts).toHaveLength(2)
    expect(conjuncts).toContain('"public"."shop_code"."claimed_at" IS NULL')
    const offer = conjuncts.find((c) =>
      /^"public"\."shop_code"\."offer_id" = \$\d+$/.test(c)
    )
    expect(valueOf(statement, offer!.split(' = ')[1])).toBe(7)
  })

  it('商品不存在: 不发 DELETE, 不写审计, 事务回滚', async () => {
    recorder.reset()
    recorder.reply(/^SELECT .* FROM "public"\."shop_offer"/, { rows: [] })

    await expect(
      clearShopCodes({ offerId: 7, scope: 'all' }, admin)
    ).resolves.toBe('商品不存在, 请刷新后重试')

    const sent = recorder.take().map(({ sql }) => sql.split(' ')[0])
    expect(sent).toEqual(['BEGIN', 'SELECT', 'ROLLBACK'])
  })
})

describe('importShopCodes 发出的 SQL', () => {
  it('一条 INSERT … ON CONFLICT DO NOTHING, 行按升序, 有效期是那个站点日的最后一毫秒', async () => {
    recorder.reply(/^INSERT INTO "public"\."shop_code"/, { rowCount: 2 })

    await expect(
      importShopCodes(
        {
          offerId: 7,
          text: 'ZZZ-3\nAAA-1\n\nMMM-2\nAAA-1',
          expiresOn: '2026-12-31'
        },
        admin
      )
    ).resolves.toEqual({ submitted: 4, inserted: 2, skipped: 2 })

    const statements = recorder.take()
    const [, insert] = expectSameClientTransaction(statements, [
      /^SELECT .* FROM "public"\."shop_offer"/,
      /^INSERT INTO "public"\."shop_code"/,
      /^INSERT INTO "public"\."admin_log"/
    ])
    const inserts = statements.filter(({ sql }) =>
      /^INSERT INTO "public"\."shop_code"/.test(collapse(sql))
    )
    expect(inserts).toHaveLength(1)
    expect(collapse(insert.sql)).toMatch(/ ON CONFLICT DO NOTHING$/)
    // 站点时间 12-31 23:59:59.999 = UTC 15:59:59.999
    expect(
      insertedRows(insert).map(({ code, offer_id, expires_at }) => ({
        code,
        offer_id,
        expires_at
      }))
    ).toEqual(
      ['AAA-1', 'MMM-2', 'ZZZ-3'].map((code) => ({
        code,
        offer_id: 7,
        expires_at: '2026-12-31 15:59:59.999'
      }))
    )

    const audit = statements.find(({ sql }) =>
      /^INSERT INTO "public"\."admin_log"/.test(collapse(sql))
    )!
    for (const code of ['AAA-1', 'MMM-2', 'ZZZ-3']) {
      expect(JSON.stringify(audit.values)).not.toContain(code)
    }
  })

  it('长期有效: expires_at 写 NULL', async () => {
    await importShopCodes({ offerId: 7, text: 'k1', expiresOn: null }, admin)

    const insert = dataStatements(recorder.take()).find(({ sql }) =>
      /^INSERT INTO "public"\."shop_code"/.test(collapse(sql))
    )!
    expect(insertedRows(insert)).toEqual([
      expect.objectContaining({ code: 'k1', offer_id: 7, expires_at: null })
    ])
  })

  // 上限的一整批也是一条语句: 4 个参数 × 2000 行, 远低于 PostgreSQL 的 65535 个绑定参数
  it('2000 行仍是一条 INSERT, 不被拆批', async () => {
    const codes = Array.from(
      { length: 2000 },
      (_, index) => `CODE-${String(index).padStart(4, '0')}`
    )
    await importShopCodes(
      { offerId: 7, text: [...codes].reverse().join('\n'), expiresOn: null },
      admin
    )

    const inserts = recorder
      .take()
      .filter(({ sql }) =>
        /^INSERT INTO "public"\."shop_code"/.test(collapse(sql))
      )
    expect(inserts).toHaveLength(1)
    expect(insertedRows(inserts[0]).map(({ code }) => code)).toEqual(codes)
  })
})
