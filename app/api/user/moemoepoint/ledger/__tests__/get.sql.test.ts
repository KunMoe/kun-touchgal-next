import { beforeEach, describe, expect, it, vi } from 'vitest'

// 收支明细依赖的编译器输出, 不连库 (录制客户端见 prisma/__tests__/support/sqlRecorder.ts)。
// 「访客只看得到自己的流水」靠的是列表与总数两条 SQL 的过滤都只有 user_id = 会话里的 uid:
// mock 掉 prisma 的单测只锁得住传给 Prisma 的 where, 这里锁住它编译出来的样子, 以及分页按
// id 倒序、LIMIT / OFFSET 由页码换算

const recorder = await vi.hoisted(async () =>
  (await import('~/prisma/__tests__/support/sqlRecorder')).createSqlRecorder()
)

vi.mock('~/prisma/index', () => recorder.module)

import { getPointLedger } from '~/app/api/user/moemoepoint/ledger/get'

const UID = 7
const LEDGER = '"public"."point_ledger"'

// WHERE 到 ORDER BY / OFFSET 之间的整段过滤条件
const filterOf = (sql: string) =>
  / WHERE (.+?) (?:ORDER BY|OFFSET) /.exec(sql.replace(/\s+/g, ' '))?.[1]

beforeEach(() => {
  recorder.reset()
  recorder.reply(/^SELECT COUNT\(\*\)/, { rows: [{ _count$_all: 0n }] })
})

describe('GET /api/user/moemoepoint/ledger 的 SQL', () => {
  it('列表与总数都只按 user_id = 会话 uid 过滤; 列表按 id 倒序, 第 3 页每页 20 条是 OFFSET 40', async () => {
    await getPointLedger(UID, { page: 3, limit: 20 })

    const statements = recorder.take()
    expect(statements).toHaveLength(2)
    const list = statements.find(({ sql }) => !/^SELECT COUNT/.test(sql))
    const count = statements.find(({ sql }) => /^SELECT COUNT/.test(sql))

    expect(list?.sql).toBe(
      `SELECT ${LEDGER}."id", ${LEDGER}."delta", ${LEDGER}."reason", ${LEDGER}."created" FROM ${LEDGER} WHERE ${LEDGER}."user_id" = $1 ORDER BY ${LEDGER}."id" DESC LIMIT $2 OFFSET $3`
    )
    expect(list?.values).toEqual([UID, '20', '40'])

    expect(filterOf(count?.sql ?? '')).toBe(`${LEDGER}."user_id" = $1`)
    expect(count?.sql).toContain(`FROM ${LEDGER} WHERE`)
    expect(count?.values[0]).toBe(UID)
  })
})
