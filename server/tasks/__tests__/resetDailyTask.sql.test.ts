import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  dataStatements,
  expectFlatConditionalUpdate
} from '~/prisma/__tests__/support/sqlShape'

// 每日重置依赖的编译器输出 (runDailyResetIfDue 那段注释的可执行版本): 不连库, 录下真实的
// Prisma 为它发出的 SQL。库拿到这些 SQL 之后在并发下的行为由 resetDailyTask.db.test.ts
// 在真库上守护

const { recorder, jsonbValue } = await vi.hoisted(async () => {
  const support = await import('~/prisma/__tests__/support/sqlRecorder')
  return {
    recorder: support.createSqlRecorder(),
    jsonbValue: support.jsonbValue
  }
})

vi.mock('~/prisma/index', () => recorder.module)

// resetDailyTask 经作业层 (server/jobs/lease.ts) 间接 import ~/lib/redis
vi.mock('~/lib/redis', () => ({
  acquireKvLock: vi.fn(),
  releaseKvLock: vi.fn(),
  renewKvLock: vi.fn()
}))

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateAllUserSessions: vi.fn()
}))

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { runDailyResetIfDue } from '~/server/tasks/resetDailyTask'

// 北京时间 2026-11-14 00:00:30
const NOW = new Date('2026-11-13T16:00:30.000Z').getTime()
const TODAY = 20261114
const YESTERDAY = 20261113

const STAMP_SELECT = /^SELECT .* FROM "public"\."admin_setting"/
const STAMP_UPDATE = /^UPDATE "public"\."admin_setting"/
const USER_UPDATE = /^UPDATE "public"\."user"/

const storedStamp = (value: unknown) =>
  recorder.reply(STAMP_SELECT, {
    rows: [{ key: 'daily_reset_day', value: jsonbValue(value) }]
  })

beforeEach(() => {
  recorder.reset()
})

describe('runDailyResetIfDue 发出的 SQL', () => {
  // 「同一个站点日至多清零一次」靠的就是这条: 两个执行者读到同一个旧日戳, 后到的那个在行锁上
  // 等, 拿到锁之后库在这一行上重新求值 WHERE, 值已经不是它读到的那个, 命中 0 行
  it('推进日戳是一条平铺 WHERE 的条件更新, 守卫是读到的旧值', async () => {
    storedStamp(YESTERDAY)

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('reset')

    const statements = recorder.take()
    const stamp = expectFlatConditionalUpdate(statements, {
      table: 'admin_setting',
      guards: ['key', 'value']
    })
    // jsonb 的参数是 JSON 文本: 新值在 SET 里, 读到的旧值在 WHERE 里
    expect(stamp.values).toContain(String(TODAY))
    expect(stamp.values).toContain(String(YESTERDAY))
    expect(stamp.values).toContain('daily_reset_day')
  })

  it('清零与推进日戳在同一个事务里, 排在它后面', async () => {
    storedStamp(YESTERDAY)

    await runDailyResetIfDue(NOW)

    const statements = recorder.take()
    const order = statements.map(({ sql }) => sql.replace(/\s+/g, ' '))
    const stampAt = order.findIndex((sql) => STAMP_UPDATE.test(sql))
    const resetAt = order.findIndex((sql) => USER_UPDATE.test(sql))
    const commitAt = order.indexOf('COMMIT')
    expect(stampAt).toBeGreaterThan(order.indexOf('BEGIN'))
    expect(resetAt).toBeGreaterThan(stampAt)
    expect(commitAt).toBeGreaterThan(resetAt)
    expect(statements[stampAt].inTransaction).toBe(true)
    expect(statements[resetAt].inTransaction).toBe(true)
    expect(statements[resetAt].transactionId).toBe(
      statements[stampAt].transactionId
    )
    // 整次只有这两条写
    expect(
      dataStatements(statements).filter(({ sql }) => !/^SELECT\b/.test(sql))
    ).toHaveLength(2)
  })

  it('库报告推进日戳的 UPDATE 影响 0 行: 不发清零', async () => {
    storedStamp(YESTERDAY)
    recorder.reply(STAMP_UPDATE, { rowCount: 0 })

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('lost-race')

    const statements = recorder.take()
    expect(statements.some(({ sql }) => USER_UPDATE.test(sql))).toBe(false)
  })

  it('日戳已经是今天: 只发那一条读', async () => {
    storedStamp(TODAY)

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('not-due')

    const statements = recorder.take()
    expect(statements).toHaveLength(1)
    expect(statements[0].sql).toMatch(STAMP_SELECT)
  })

  // 两个进程同时第一次运行: 各发一条 ON CONFLICT 的插入, 不会有一个撞主键
  it('还没有日戳: 一条原生 upsert 记下今天, 不开事务、不碰 user', async () => {
    await expect(runDailyResetIfDue(NOW)).resolves.toBe('seeded')

    const statements = recorder.take()
    const writes = statements.filter(({ sql }) => !/^SELECT\b/.test(sql))
    expect(writes).toHaveLength(1)
    expect(writes[0].sql).toMatch(
      /^INSERT INTO "public"\."admin_setting" .* ON CONFLICT \("key"\) DO UPDATE SET /
    )
    expect(writes[0].inTransaction).toBe(false)
    expect(writes[0].values).toContain(String(TODAY))
  })
})
