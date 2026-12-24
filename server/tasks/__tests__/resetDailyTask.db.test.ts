import { randomUUID } from 'crypto'
import pg from 'pg'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import { kunSql } from '~/prisma/builder'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract
} from '~/server/db/__tests__/dbContract'
import { kunExisting } from '~/server/db/rows'

// 每日重置在真实 PostgreSQL 上的样子 (运行方式见 server/db/__tests__/dbContract.ts)。
// resetDailyTask.sql.test.ts 只能证明推进日戳的 UPDATE 是平铺的条件更新; 「并发的执行者里
// 恰好一个清零」「清零失败则日戳不前进」是库拿到这些语句之后的行为, 得在这里看

const { invalidateAllUserSessionsMock } = vi.hoisted(() => ({
  invalidateAllUserSessionsMock: vi.fn()
}))

// 会话缓存在 Redis 里, 与这里要看的事无关; 只数它被叫了几次
vi.mock('~/server/auth/sessionCache', () => ({
  invalidateAllUserSessions: invalidateAllUserSessionsMock
}))

// resetDailyTask 经作业层 (server/jobs/lease.ts) 间接 import ~/lib/redis
vi.mock('~/lib/redis', () => ({
  acquireKvLock: vi.fn(),
  releaseKvLock: vi.fn(),
  renewKvLock: vi.fn()
}))

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

// 北京时间 2026-11-14 00:00:30
const NOW = new Date('2026-11-13T16:00:30.000Z').getTime()
const TODAY = 20261114
const YESTERDAY = 20261113
const KEY = 'daily_reset_day'

// 同时起跑的执行者数。每个都要占一条池里的连接等锁, 连接池上限是 10
const CONCURRENCY = 8

describe.skipIf(!dbContractUrl)('daily reset on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let runDailyResetIfDue: typeof import('~/server/tasks/resetDailyTask').runDailyResetIfDue
  let createdUserIds: number[] = []
  const clients: pg.Client[] = []

  const run = (statement: ReturnType<typeof kunSql>) =>
    prisma.execute(statement.affectedCount().build())

  beforeAll(async () => {
    prisma = await openDbContract()
    ;({ runDailyResetIfDue } = await import('~/server/tasks/resetDailyTask'))
  })

  beforeEach(() => {
    invalidateAllUserSessionsMock.mockReset().mockResolvedValue(undefined)
  })

  afterEach(async () => {
    // 先收连接: 失败的用例可能还握着行锁, 不收的话下面的删除会一直等
    await Promise.all(clients.splice(0).map((client) => client.end()))
    await run(kunSql`DROP TRIGGER IF EXISTS kun_reset_contract_fail ON "user"`)
    await run(kunSql`DROP FUNCTION IF EXISTS kun_reset_contract_fail()`)
    await prisma.orm.public.user
      .where((user) => user.id.in(createdUserIds))
      .deleteAndCount()
    await prisma.orm.public.admin_setting.where({ key: KEY }).deleteAndCount()
    createdUserIds = []
  })

  afterAll(async () => {
    await closeDbContract()
  })

  const connect = async () => {
    const client = new pg.Client({ connectionString: dbContractUrl })
    await client.connect()
    clients.push(client)
    return client
  }

  const newUser = async (daily: {
    daily_check_in?: number
    daily_image_count?: number
    daily_upload_size?: number
  }) => {
    const user = await prisma.orm.public.user.select('id').create({
      name: randomUUID().slice(0, 17),
      email: `${randomUUID()}@example.com`,
      password: 'hash',
      ...daily
    })
    createdUserIds.push(user.id)
    return user
  }

  const dailyOf = (id: number) =>
    prisma.orm.public.user
      .where({ id })
      .select(
        'daily_check_in',
        'daily_image_count',
        'daily_upload_size',
        'updated'
      )
      .firstOrThrow()

  const setStamp = (value: number) =>
    prisma.orm.public.admin_setting.create({ key: KEY, value })

  const stamp = async () =>
    (await prisma.orm.public.admin_setting.where({ key: KEY }).first())?.value

  // 等到恰有 expected 个会话排在锁上。观察用的连接不开事务: pg_stat_activity 在同一个事务
  // 里读到的是第一次读取时的快照
  const waitForLockWaiters = async (observer: pg.Client, expected: number) => {
    for (let i = 0; ; i++) {
      const { rows } = await observer.query<{
        wait_event_type: string | null
        query: string
      }>(
        `SELECT wait_event_type, left(query, 60) AS query
         FROM pg_stat_activity
         WHERE datname = current_database() AND pid <> pg_backend_pid()`
      )
      const waiting = rows.filter((row) => row.wait_event_type === 'Lock')
      if (waiting.length === expected) {
        return
      }
      // 上限要低于用例的超时 (默认 5 秒), 否则先到的是超时, 这条带现场的错误出不来
      if (i > 150) {
        throw new Error(
          `等了 3 秒只有 ${waiting.length}/${expected} 个会话排在锁上: ${JSON.stringify(rows)}`
        )
      }
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }

  it('还没有日戳: 记下今天, 不清零', async () => {
    const user = await newUser({ daily_check_in: 1, daily_image_count: 4 })

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('seeded')

    await expect(stamp()).resolves.toBe(TODAY)
    await expect(dailyOf(user.id)).resolves.toMatchObject({
      daily_check_in: 1,
      daily_image_count: 4
    })
    expect(invalidateAllUserSessionsMock).not.toHaveBeenCalled()
  })

  it('日戳是昨天: 三列清零、日戳到今天; 再来一次什么都不做', async () => {
    await setStamp(YESTERDAY)
    const [active, uploader, negative, idle] = await Promise.all([
      newUser({ daily_check_in: 1, daily_image_count: 4 }),
      newUser({ daily_upload_size: 12.345 }),
      // 退还越过清零留下的负值也要抹掉 (not: 0 而不是 gt: 0)
      newUser({ daily_image_count: -1 }),
      newUser({})
    ])
    const idleBefore = await dailyOf(idle.id)

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('reset')

    await expect(stamp()).resolves.toBe(TODAY)
    for (const user of [active, uploader, negative]) {
      await expect(dailyOf(user.id)).resolves.toMatchObject({
        daily_check_in: 0,
        daily_image_count: 0,
        daily_upload_size: 0
      })
    }
    // 三列本来就是 0 的行不重写: updated 没被推
    await expect(dailyOf(idle.id)).resolves.toEqual(idleBefore)
    expect(invalidateAllUserSessionsMock).toHaveBeenCalledTimes(1)

    // 清零之后又有人签到: 同一个站点日里不再清
    kunExisting(
      await prisma.orm.public.user
        .where({ id: active.id })
        .select('id')
        .updateFirst({ daily_check_in: 1 })
    )
    await expect(runDailyResetIfDue(NOW)).resolves.toBe('not-due')
    await expect(dailyOf(active.id)).resolves.toMatchObject({
      daily_check_in: 1
    })
    expect(invalidateAllUserSessionsMock).toHaveBeenCalledTimes(1)
  })

  // 留着一个未来的日戳, 每一拍都判成「还没到」, 直到那一天为止全站都不清
  it.each([
    ['比明天还新', 202611140],
    ['被写成了日期字符串', '2026-11-13']
  ])('日戳%s: 改回今天、这一次不清零, 第二天照常清', async (_label, value) => {
    await prisma.orm.public.admin_setting.create({ key: KEY, value })
    const user = await newUser({ daily_check_in: 1 })

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('seeded')

    await expect(stamp()).resolves.toBe(TODAY)
    await expect(dailyOf(user.id)).resolves.toMatchObject({ daily_check_in: 1 })
    expect(invalidateAllUserSessionsMock).not.toHaveBeenCalled()

    await expect(runDailyResetIfDue(NOW + 24 * 60 * 60 * 1000)).resolves.toBe(
      'reset'
    )

    await expect(stamp()).resolves.toBe(20261115)
    await expect(dailyOf(user.id)).resolves.toMatchObject({ daily_check_in: 0 })
  })

  // 锁闸门: 另一条连接先占住日戳行, 等所有执行者推进日戳的 UPDATE 都排在行锁后面再放行。
  // 它们读日戳时都读到昨天 (读不等行锁), 谁清零只取决于库拿到锁之后怎么重新求值 WHERE
  it('并发的执行者都读到昨天的日戳: 恰好一个清零, 其余命中 0 行', async () => {
    await setStamp(YESTERDAY)
    const user = await newUser({ daily_check_in: 1, daily_upload_size: 3 })
    const [holder, observer] = [await connect(), await connect()]
    await holder.query('BEGIN')
    await holder.query(
      'SELECT 1 FROM admin_setting WHERE key = $1 FOR UPDATE',
      [KEY]
    )

    const pending = Array.from({ length: CONCURRENCY }, () =>
      runDailyResetIfDue(NOW)
    )
    const settled = Promise.allSettled(pending)
    try {
      await waitForLockWaiters(observer, CONCURRENCY)
    } finally {
      await holder.query('COMMIT')
      await settled
    }
    const outcomes = await Promise.all(pending)

    expect(outcomes.filter((outcome) => outcome === 'reset')).toHaveLength(1)
    expect(outcomes.filter((outcome) => outcome === 'lost-race')).toHaveLength(
      CONCURRENCY - 1
    )
    await expect(stamp()).resolves.toBe(TODAY)
    await expect(dailyOf(user.id)).resolves.toMatchObject({
      daily_check_in: 0,
      daily_upload_size: 0
    })
    expect(invalidateAllUserSessionsMock).toHaveBeenCalledTimes(1)
  })

  // 清零那条 UPDATE 在库里失败 (这里用触发器造; 线上是死锁牺牲者、超时、连接断开):
  // 日戳必须跟着回滚, 否则这一天就再也不会清了
  it('清零失败: 日戳留在昨天, 下一次补上', async () => {
    await setStamp(YESTERDAY)
    const user = await newUser({ daily_check_in: 1 })
    await run(kunSql`
      CREATE FUNCTION kun_reset_contract_fail() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'kun reset contract: forced failure';
      END $$ LANGUAGE plpgsql`)
    await run(kunSql`
      CREATE TRIGGER kun_reset_contract_fail BEFORE UPDATE ON "user"
      FOR EACH ROW EXECUTE FUNCTION kun_reset_contract_fail()`)

    await expect(runDailyResetIfDue(NOW)).rejects.toThrow()

    await expect(stamp()).resolves.toBe(YESTERDAY)
    await expect(dailyOf(user.id)).resolves.toMatchObject({ daily_check_in: 1 })
    expect(invalidateAllUserSessionsMock).not.toHaveBeenCalled()

    await run(kunSql`DROP TRIGGER kun_reset_contract_fail ON "user"`)
    await expect(runDailyResetIfDue(NOW)).resolves.toBe('reset')

    await expect(stamp()).resolves.toBe(TODAY)
    await expect(dailyOf(user.id)).resolves.toMatchObject({ daily_check_in: 0 })
    expect(invalidateAllUserSessionsMock).toHaveBeenCalledTimes(1)
  })
})
