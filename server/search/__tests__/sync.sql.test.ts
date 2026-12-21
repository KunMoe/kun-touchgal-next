import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectFlatConditionalUpdate } from '~/prisma/__tests__/support/sqlShape'

// 写出箱 drain 依赖的编译器输出, 不连库。成功删行与被拒记账都按 (patch_id, seq) 当 CAS 用:
// 两个条件必须平铺在 DELETE / UPDATE 自己的 WHERE 里, 处理期间有新的入队 (seq 已换发) 时
// 库在这一行上重新求值才会不命中, 新内容不会被当成已同步删掉、也不会替旧内容背失败次数。
// 库拿到这些 SQL 之后的行为由 sync.db.test.ts 在真库上守护

const { recorder, meili } = await vi.hoisted(async () => ({
  recorder: (
    await import('~/prisma/__tests__/support/sqlRecorder')
  ).createSqlRecorder(),
  meili: { task: { status: 'succeeded' } as object }
}))

vi.mock('~/prisma/index', () => recorder.module)

// 夹具的 patch 不存在 (findUnique / findMany 默认读回空), drain 走删除分支
vi.mock('~/lib/meilisearch', () => ({
  getMeiliClient: () => ({
    index: () => ({
      deleteDocument: () => ({ waitTask: async () => meili.task }),
      deleteDocuments: () => ({ waitTask: async () => meili.task })
    })
  })
}))

vi.mock('~/server/jobs/lease', () => ({
  withJobLease: async (
    _spec: unknown,
    fn: (lease: {
      signal: AbortSignal
      progress: () => void
    }) => Promise<unknown>
  ) => ({
    ran: true,
    value: await fn({
      signal: new AbortController().signal,
      progress: () => {}
    })
  })
}))

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { drainSearchOutbox } from '~/server/search/sync'

const CLAIM = /^SELECT .* FROM "public"\."search_outbox"/
const DELETE_OUTBOX = /^DELETE FROM "public"\."search_outbox"/

const claimOne = () =>
  recorder.reply(CLAIM, {
    rows: [{ patch_id: 5, seq: 41, attempts: 2 }]
  })

const whereOf = (sql: string) =>
  sql.replace(/\s+/g, ' ').split(' WHERE ').slice(1).join(' WHERE ')

beforeEach(() => {
  recorder.reset()
  meili.task = { status: 'succeeded' }
})

describe('drainSearchOutbox 发出的 SQL', () => {
  it('同步成功后的删行是一条 DELETE, (patch_id, seq) 平铺在它自己的 WHERE 里', async () => {
    claimOne()

    await drainSearchOutbox()

    const deletes = recorder
      .take()
      .filter(({ sql }) => DELETE_OUTBOX.test(sql.replace(/\s+/g, ' ')))
    expect(deletes).toHaveLength(1)
    const where = whereOf(deletes[0].sql)
    expect(where).not.toMatch(/\b(SELECT|EXISTS|JOIN|WITH|FROM)\b/i)
    expect(where).toMatch(/"search_outbox"\."patch_id" = \$\d+/)
    expect(where).toMatch(/"search_outbox"\."seq" = \$\d+/)
    expect(deletes[0].values).toEqual(expect.arrayContaining([5, 41]))
  })

  it('一批写成之后的删行是一条 DELETE, 每行的 (patch_id, seq) 成对平铺在它自己的 WHERE 里', async () => {
    recorder.reply(CLAIM, {
      rows: [
        { patch_id: 5, seq: 41, attempts: 2 },
        { patch_id: 6, seq: 42, attempts: 0 }
      ]
    })

    await drainSearchOutbox()

    const deletes = recorder
      .take()
      .filter(({ sql }) => DELETE_OUTBOX.test(sql.replace(/\s+/g, ' ')))
    expect(deletes).toHaveLength(1)
    const where = whereOf(deletes[0].sql)
    expect(where).not.toMatch(/\b(SELECT|EXISTS|JOIN|WITH|FROM|IN)\b/i)
    // 每一对是一个 AND, 对与对之间 OR: 不能拆成 patch_id IN (...) AND seq IN (...)
    const pair =
      /\((?:"public"\.)?"search_outbox"\."patch_id" = \$\d+ AND (?:"public"\.)?"search_outbox"\."seq" = \$\d+\)/g
    expect(where.match(pair)).toHaveLength(2)
    expect(where).toMatch(/\) OR \(/)
    expect(deletes[0].values).toEqual(expect.arrayContaining([5, 41, 6, 42]))
  })

  it('被拒时的记账是一条平铺 WHERE 的条件 UPDATE, 不删行', async () => {
    claimOne()
    meili.task = {
      status: 'failed',
      error: { code: 'invalid_document_id', type: 'invalid_request' }
    }

    await drainSearchOutbox()

    const statements = recorder.take()
    const update = expectFlatConditionalUpdate(statements, {
      table: 'search_outbox',
      guards: ['patch_id', 'seq']
    })
    expect(update.values).toEqual(expect.arrayContaining([5, 41, 3]))
    expect(
      statements.some(({ sql }) => DELETE_OUTBOX.test(sql.replace(/\s+/g, ' ')))
    ).toBe(false)
  })

  it('引擎整体收不了写入时把这一行挪开, 同样是平铺 WHERE 的条件 UPDATE', async () => {
    claimOne()
    meili.task = {
      status: 'failed',
      error: { code: 'internal', type: 'internal' }
    }

    await drainSearchOutbox()

    const update = expectFlatConditionalUpdate(recorder.take(), {
      table: 'search_outbox',
      guards: ['patch_id', 'seq']
    })
    expect(update.sql).not.toMatch(/"attempts"/)
    expect(update.values).toEqual(expect.arrayContaining([5, 41]))
  })
})
