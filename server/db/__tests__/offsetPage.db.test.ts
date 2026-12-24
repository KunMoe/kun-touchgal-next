import { randomUUID } from 'crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createSqlRecorder } from '~/prisma/__tests__/support/sqlRecorder'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract
} from '~/server/db/__tests__/dbContract'
import {
  kunOffsetSlice,
  kunOrder,
  kunPageSlice,
  type KunOrderKey,
  type KunTotalOrderBy
} from '~/server/db/offsetPage'
import type { KunTx } from '~/prisma/createClient'

// 分页的读取在真实 PostgreSQL 上的样子 (运行方式见 dbContract.ts)。发出去的语句由
// prisma/offsetPageLookup.ts 改写过, 这里证明两件事: 每一页恰好是整份列表的那一段, 以及被跳过的行
// 不再算关系的子查询。语句的写法由 prisma/__tests__/compile-contract.test.ts 守护

const TOTAL = 60
const LIMIT = 7

interface PlanNode {
  'Parent Relationship'?: string
  'Actual Loops': number
  Plans?: PlanNode[]
}

const subPlanLoops = (node: PlanNode): number[] => [
  ...(node['Parent Relationship'] === 'SubPlan' ? [node['Actual Loops']] : []),
  ...(node.Plans ?? []).flatMap(subPlanLoops)
]

describe.skipIf(!dbContractUrl)('offset paging on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let client: pg.Client
  let userId = 0
  let gameId = 0

  const comments = (db: KunTx) =>
    db.orm.public.game_comment
      .where({ game_id: gameId })
      .select('id', 'created')
      .include('user', (user) => user.select('name'))
      .include('like_by', (like) => like.count())

  const loopsOf = async (sql: string, values: unknown[]) => {
    const { rows } = await client.query<{ 'QUERY PLAN': { Plan: PlanNode }[] }>(
      `EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`,
      values
    )
    return subPlanLoops(rows[0]['QUERY PLAN'][0].Plan)
  }

  beforeAll(async () => {
    prisma = await openDbContract()
    client = new pg.Client({ connectionString: dbContractUrl })
    await client.connect()

    const name = randomUUID().slice(0, 17)
    const user = await prisma.orm.public.user
      .select('id')
      .create({ name, email: `${name}@example.com`, password: 'x' })
    userId = user.id
    const game = await prisma.orm.public.game.select('id').create({
      name,
      unique_id: randomUUID().slice(0, 8),
      banner: '',
      introduction: '',
      released: 'unknown',
      user_id: userId
    })
    gameId = game.id

    // created 只有 3 种取值, 大多数行并列: 先后要靠末位的 id 定
    const created = [1, 2, 3].map((day) => new Date(Date.UTC(2026, 0, day)))
    const rows = await prisma.orm.public.game_comment
      .select('id')
      .createAll(
        Array.from({ length: TOTAL }, (_, i) => ({
          content: `c${i}`,
          created: created[i % 3],
          user_id: userId,
          game_id: gameId
        }))
      )
      .toArray()
    await prisma.orm.public.user_game_comment_like_relation.createAndCount(
      rows
        .filter((_, i) => i % 4 === 0)
        .map(({ id }) => ({ comment_id: id, user_id: userId }))
    )
  })

  afterAll(async () => {
    if (prisma) {
      await prisma.orm.public.user.where({ id: userId }).deleteAndCount()
      await client?.end()
    }
    await closeDbContract()
  })

  it.each<[string, KunTotalOrderBy<KunOrderKey>]>([
    ['created 并列', [{ created: 'desc' }, { id: 'desc' }]],
    ['按关联行的数目', [{ like_by: { _count: 'desc' } }, { id: 'asc' }]]
  ])('逐页拼起来就是整份列表: %s', async (_, orderBy) => {
    const whole = await comments(prisma).with(kunOrder(orderBy)).all()
    expect(whole).toHaveLength(TOTAL)

    const paged = []
    for (let page = 1; page <= Math.ceil(TOTAL / LIMIT) + 1; page++) {
      paged.push(
        ...(await comments(prisma)
          .with(kunPageSlice({ page, limit: LIMIT }, orderBy))
          .all())
      )
    }
    expect(paged).toEqual(whole)
  })

  it('关系的子查询只对这一页的行执行', async () => {
    const recorder = createSqlRecorder()
    await comments(recorder.prisma)
      .with(kunOffsetSlice(42, LIMIT, [{ created: 'desc' }, { id: 'desc' }]))
      .all()
    const [{ sql, values }] = recorder.take()

    expect(await loopsOf(sql, values)).toEqual([LIMIT, LIMIT])
  })

  // 改写的前提。哪天这一例变红, 说明 PostgreSQL 不再给跳过的行算投影, 改写就可以拿掉了
  it('对照: OFFSET 直接写在外层时, 跳过的行也执行', async () => {
    const loops = await loopsOf(
      `SELECT c.id, (SELECT count(*) FROM user_game_comment_like_relation l WHERE l.comment_id = c.id)
       FROM game_comment c WHERE c.game_id = $1 ORDER BY c.created DESC, c.id DESC LIMIT $2 OFFSET $3`,
      [gameId, LIMIT, 42]
    )

    expect(loops).toEqual([42 + LIMIT])
  })
})
