import { randomUUID } from 'crypto'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { kunSql } from '~/prisma/builder'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract
} from '~/server/db/__tests__/dbContract'
import { kunPageSlice } from '~/server/db/offsetPage'
import { buildGalgameOrderBy } from '~/server/galgame/galgameQuery'

// 「评分」排序键 game_rating_stat.weighted 在真实 PostgreSQL 上的值与顺序 (运行方式见
// server/db/__tests__/dbContract.ts)。它由触发器算 (db/migrations/0039), 应用的语句里没有它,
// mock 看不到这一层

describe.skipIf(!dbContractUrl)('评分的加权分 (真库)', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let kunTx: typeof import('~/server/db/tx').kunTx
  let recomputeGameRatingStats: typeof import('~/server/game/rating/stat').recomputeGameRatingStats
  let createdUserIds: number[] = []

  beforeAll(async () => {
    prisma = await openDbContract()
    ;({ kunTx } = await import('~/server/db/tx'))
    ;({ recomputeGameRatingStats } = await import('~/server/game/rating/stat'))
  })

  afterEach(async () => {
    // 作品、评价与统计行都随 user 级联
    await prisma.orm.public.user
      .where((user) => user.id.in(createdUserIds))
      .deleteAndCount()
    createdUserIds = []
  })

  afterAll(async () => {
    await closeDbContract()
  })

  const newUser = async () => {
    const user = await prisma.orm.public.user.select('id').create({
      name: randomUUID().slice(0, 17),
      email: `${randomUUID()}@example.com`,
      password: 'hash'
    })
    createdUserIds.push(user.id)
    return user.id
  }

  const newGame = async (userId: number) =>
    (
      await prisma.orm.public.game.create({
        unique_id: randomUUID().slice(0, 8),
        name: 'weighted rating contract',
        user_id: userId
      })
    ).id

  const rate = async (gameId: number, overall: number, count: number) => {
    for (let i = 0; i < count; i++) {
      await prisma.orm.public.game_rating.create({
        recommend: 'yes',
        overall,
        user_id: await newUser(),
        game_id: gameId
      })
    }
  }

  const statOf = (gameId: number) =>
    prisma.orm.public.game_rating_stat
      .where({ game_id: gameId })
      .select('avg_overall', 'count', 'weighted')
      .first()

  it('重算统计时一起算出: 票数少的靠向 6.87, 没有评分的是 0', async () => {
    const owner = await newUser()
    const one = await newGame(owner)
    const many = await newGame(owner)
    const none = await newGame(owner)
    await rate(one, 10, 1)
    await rate(many, 9, 12)

    await kunTx('contract', (ctx) =>
      recomputeGameRatingStats([one, many, none], ctx.tx)
    )

    expect(await statOf(one)).toEqual({
      avg_overall: 10,
      count: 1,
      weighted: expect.closeTo((10 + 68.7) / 11, 10)
    })
    expect(await statOf(many)).toEqual({
      avg_overall: 9,
      count: 12,
      weighted: expect.closeTo((108 + 68.7) / 22, 10)
    })
    expect(await statOf(none)).toEqual({
      avg_overall: 0,
      count: 0,
      weighted: 0
    })

    // 1 票的 10 分排在 12 票的 9 分后面, 没有评分的在末尾
    const sorted = await prisma.orm.public.game
      .select('id')
      .with(
        kunPageSlice(
          { page: 1, limit: 10 },
          buildGalgameOrderBy('rating', 'desc')
        )
      )
      .all()
    expect(sorted.map((game) => game.id)).toEqual([many, one, none])
  })

  it('写入方不认识这一列也算得对, 手工改它会被重算回来', async () => {
    const game = await newGame(await newUser())
    await prisma.execute(
      kunSql`
        INSERT INTO game_rating_stat (game_id, avg_overall, count, updated)
        VALUES (${game}, 8, 10, now())
        ON CONFLICT (game_id) DO UPDATE
          SET avg_overall = EXCLUDED.avg_overall, count = EXCLUDED.count`
        .affectedCount()
        .build()
    )
    const expected = expect.closeTo((80 + 68.7) / 20, 10)
    expect((await statOf(game))?.weighted).toEqual(expected)

    await prisma.orm.public.game_rating_stat
      .where({ game_id: game })
      .updateAndCount({ weighted: 99 })
    expect((await statOf(game))?.weighted).toEqual(expected)
  })
})
