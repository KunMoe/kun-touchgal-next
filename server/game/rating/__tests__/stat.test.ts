import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import type { KunTx } from '~/prisma/index'

const { executeMock } = vi.hoisted(() => ({
  executeMock: vi.fn()
}))

const transactionClient = kunTxDouble({ execute: executeMock })

import { RATING_STATUS } from '~/constants/contentStatus'
import {
  recomputeGameRatingStat,
  recomputeGameRatingStats
} from '~/server/game/rating/stat'

expectTypeOf(recomputeGameRatingStat).parameters.toEqualTypeOf<
  [number, KunTx]
>()

expectTypeOf(recomputeGameRatingStats).parameters.toEqualTypeOf<
  [number[], KunTx]
>()

beforeEach(() => {
  vi.clearAllMocks()
  executeMock.mockResolvedValue(1)
})

describe('game rating statistics', () => {
  it('locks unique game ids and batch-upserts every rating bucket', async () => {
    await recomputeGameRatingStats([42, 7, 42], transactionClient)

    expect(executeMock).toHaveBeenCalledTimes(2)

    // 评分统计域 (481002) 的通告锁, 键是去重升序后的 game id (server/db/locks.ts 的 lockAdvisory)
    expect(executeMock.mock.calls[0][0]).toEqual({
      sql: "SELECT pg_advisory_xact_lock(?, ordered.key) FROM unnest(string_to_array(?, ',')::int[]) AS ordered(key) ORDER BY ordered.key",
      values: [481002, '7,42']
    })

    const { sql: upsertSql, values } = executeMock.mock.calls[1][0]
    expect(values).toEqual([RATING_STATUS.public, [7, 42]])
    expect(upsertSql).toContain('INSERT INTO game_rating_stat')
    expect(upsertSql).toContain('FROM game AS g')
    expect(upsertSql).toContain('LEFT JOIN game_rating AS r')
    expect(upsertSql).toContain('r.status = ?')
    expect(upsertSql).toContain('COALESCE(AVG(r.overall), 0)::double precision')
    expect(upsertSql).toContain('COUNT(r.id)::int')
    ;[
      ['strong_no', 'rec_strong_no'],
      ['no', 'rec_no'],
      ['neutral', 'rec_neutral'],
      ['yes', 'rec_yes'],
      ['strong_yes', 'rec_strong_yes']
    ].forEach(([recommend, field]) => {
      expect(upsertSql).toContain(
        `COUNT(r.id) FILTER (WHERE r.recommend = '${recommend}')::int AS ${field}`
      )
    })
    for (let overall = 1; overall <= 10; overall++) {
      expect(upsertSql).toContain(
        `COUNT(r.id) FILTER (WHERE r.overall = ${overall})::int AS o${overall}`
      )
    }
    expect(upsertSql).toContain('ON CONFLICT (game_id) DO UPDATE')
    expect(upsertSql.match(/statement_timestamp\(\)/g)).toHaveLength(2)
    expect(
      upsertSql.match(/statement_timestamp\(\) AT TIME ZONE 'UTC'/g)
    ).toHaveLength(2)
    expect(upsertSql).not.toContain('NOW()')
  })

  it('waits for the advisory lock before upserting statistics', async () => {
    const lock = Promise.withResolvers<number>()
    executeMock.mockImplementationOnce(() => lock.promise)

    const result = recomputeGameRatingStats([42], transactionClient)

    expect(executeMock).toHaveBeenCalledTimes(1)

    lock.resolve(1)
    await result

    expect(executeMock).toHaveBeenCalledTimes(2)
  })

  it('keeps the single-game API on the same batch path', async () => {
    await recomputeGameRatingStat(42, transactionClient)

    expect(executeMock).toHaveBeenCalledTimes(2)
  })

  it('skips empty batches without executing SQL', async () => {
    await recomputeGameRatingStats([], transactionClient)

    expect(executeMock).not.toHaveBeenCalled()
  })
})
