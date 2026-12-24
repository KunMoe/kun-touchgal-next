import { randomUUID } from 'crypto'
import pg from 'pg'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract
} from '~/server/db/__tests__/dbContract'

// server/db/locks.ts 的两把锁在真实 PostgreSQL 上的样子 (运行方式见 dbContract.ts)。
// 1. game 聚合的重算只剩 game 行锁这一把互斥量: 行锁被别人拿着时, 重算必须停在它的第一条
//    语句上, 放行之后读到的是对方提交后的资源集。先读后锁的话, 这里读到的是旧的资源集, 写回去
//    就是丢更新。退役的 481001 通告锁全程被第三条连接占着: 重算要是还取它, 就永远走不完
// 2. 单个键的通告锁: 拿的是两个 int 键的重载、持有到提交、同一个键的后来者真的在等。应用里
//    取它的单测全是 mock, 证明不了这些。原来以收藏为金丝雀, 收藏与点赞的通告锁退役 (T54)
//    之后挪到这里, 直接调 lockAdvisory
// 3. 一组键的通告锁按键升序逐个取, 与传进来的顺序无关

// 重算提交后的缓存失效落在 Redis 上, 与这里要看的事无关
vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCache: vi.fn(async () => undefined)
}))

vi.mock('~/lib/redis', () => ({
  acquireKvLock: vi.fn(),
  delKv: vi.fn(),
  getKv: vi.fn(),
  releaseKvLock: vi.fn()
}))

vi.mock('~/lib/s3', () => ({
  copyObject: vi.fn(),
  deleteFileFromS3: vi.fn(),
  headObject: vi.fn()
}))

vi.mock('~/server/storage/s3Outbox', () => ({
  enqueueS3Deletion: vi.fn()
}))

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: vi.fn()
}))

interface Session {
  pid: number
  wait_event_type: string | null
  query: string
}

describe.skipIf(!dbContractUrl)('locks on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let recalcGameType: typeof import('~/server/game/resource/_helper').recalcGameType
  let kunTx: typeof import('~/server/db/tx').kunTx
  let lockAdvisory: typeof import('~/server/db/locks').lockAdvisory
  let ADVISORY_DOMAIN: typeof import('~/server/db/locks').ADVISORY_DOMAIN
  let createdUserIds: number[] = []
  const clients: pg.Client[] = []

  beforeAll(async () => {
    prisma = await openDbContract()
    ;({ recalcGameType } = await import('~/server/game/resource/_helper'))
    ;({ kunTx } = await import('~/server/db/tx'))
    ;({ lockAdvisory, ADVISORY_DOMAIN } = await import('~/server/db/locks'))
  })

  afterEach(async () => {
    // 先收连接: 失败的用例可能还握着锁, 不收的话下面的删除会一直等
    await Promise.all(clients.splice(0).map((client) => client.end()))
    // Galgame 与资源都随 user 级联
    await prisma.orm.public.user
      .where((user) => user.id.in(createdUserIds))
      .deleteAndCount()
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

  // 等到有会话排在 holder 拿着的锁上, 返回它。只认被 holder 挡住的 (pg_blocking_pids), 库里
  // 别的等待者不算。观察用的连接不开事务: pg_stat_activity 在同一个事务里读到的是第一次读取
  // 时的快照
  const waitForLockWaiter = async (observer: pg.Client, holder: pg.Client) => {
    const { rows: self } = await holder.query<{ pid: number }>(
      'SELECT pg_backend_pid() AS pid'
    )
    for (let i = 0; ; i++) {
      const { rows } = await observer.query<Session>(
        `SELECT pid, wait_event_type, query
         FROM pg_stat_activity
         WHERE datname = current_database()
           AND $1::int = ANY(pg_blocking_pids(pid))`,
        [self[0].pid]
      )
      if (rows.length > 0) {
        return rows[0]
      }
      // 上限要低于用例的超时 (默认 5 秒), 否则先到的是超时, 这条带现场的错误出不来
      if (i > 150) {
        throw new Error('等了 3 秒没有会话排在持锁连接的锁上')
      }
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }

  it('聚合重算停在 game 行锁上: 对方提交之前不读资源, 放行后按提交后的资源集写三列; 不取退役的 481001 通告锁', async () => {
    const user = await prisma.orm.public.user.select('id').create({
      name: randomUUID().slice(0, 17),
      email: `${randomUUID()}@example.com`,
      password: 'hash'
    })
    createdUserIds.push(user.id)
    const game = await prisma.orm.public.game.create({
      unique_id: randomUUID().slice(0, 8),
      name: 'game aggregate lock',
      user_id: user.id,
      type: ['before'],
      language: ['before'],
      platform: ['before']
    })
    const resource = await prisma.orm.public.game_resource.create({
      section: 'galgame',
      type: ['before'],
      language: ['before'],
      platform: ['before'],
      emulator_type: [],
      user_id: user.id,
      game_id: game.id
    })

    const [holder, observer, retired] = [
      await connect(),
      await connect(),
      await connect()
    ]
    // 退役的域 (481001, game.id) 从头到尾被占着 (连接在 afterEach 里才断开)。写字面量:
    // 这是「重算不再取这把锁」的判据, 不跟着登记表走
    await retired.query('BEGIN')
    await retired.query('SELECT pg_advisory_xact_lock(481001, $1::int)', [
      game.id
    ])
    await holder.query('BEGIN')
    await holder.query('SELECT id FROM game WHERE id = $1 FOR NO KEY UPDATE', [
      game.id
    ])

    const pending = recalcGameType(game.id)
    const settled = Promise.allSettled([pending])
    try {
      const waiter = await waitForLockWaiter(observer, holder)
      // 停在锁语句上, 不是读完资源之后停在末尾的 UPDATE 上
      expect(waiter.query.replace(/\s+/g, ' ').trim()).toBe(
        'SELECT "game"."id" AS "id" FROM "public"."game" WHERE "game"."id" IN ($1) ORDER BY "game"."id" ASC FOR NO KEY UPDATE OF "game"'
      )

      // 持锁的一方改掉资源的三列: 不改 status, 计数触发器不动
      await holder.query(
        `UPDATE game_resource
         SET type = '{after}', language = '{after}', platform = '{after}'
         WHERE id = $1`,
        [resource.id]
      )
    } finally {
      await holder.query('COMMIT')
      await settled
    }
    // 481001 还被占着: 重算走得完, 说明它没有去等这把锁
    await pending

    expect(
      await prisma.orm.public.game
        .where({ id: game.id })
        .select('type', 'language', 'platform')
        .first()
    ).toEqual({ type: ['after'], language: ['after'], platform: ['after'] })
  })

  // pg_locks 分不出事务级与会话级的锁, 「事务级」是从两件事合起来看的: 事务中途锁还在,
  // 提交之后连接还开着 (池里的连接不关) 而锁没了
  it('单个键的通告锁是 (域, 键) 两个 int 键的重载: 走到后面的语句时仍在手里, 提交后连接上不留; 同一个键的后来者排在它上面, 别的键不受牵连', async () => {
    // 键不对应任何行; 取在 int4 的高位, 与别的用例不相交
    const [key, otherKey, gateKey] = [1900000011, 1900000012, 1900000013]
    const namespace = ADVISORY_DOMAIN.ratingStat
    const [holder, observer] = [await connect(), await connect()]
    await holder.query('BEGIN')
    await holder.query('SELECT pg_advisory_xact_lock($1::int, $2::int)', [
      namespace,
      gateKey
    ])

    const locksOn = async (lockKey: number) =>
      (
        await observer.query<{
          pid: number
          objsubid: number
          mode: string
          granted: boolean
        }>(
          `SELECT pid, objsubid::int4 AS objsubid, mode, granted
           FROM pg_locks
           WHERE locktype = 'advisory' AND classid = $1 AND objid = $2
           ORDER BY granted DESC, pid`,
          [namespace, lockKey]
        )
      ).rows

    // 先到者拿到 key, 停在下一条语句 (闸门占着的 gateKey) 上
    const pending: Promise<unknown>[] = [
      kunTx('test.locks.advisory.first', async ({ tx }) => {
        await lockAdvisory(tx, 'ratingStat', key)
        await lockAdvisory(tx, 'ratingStat', gateKey)
      })
    ]
    try {
      const first = await waitForLockWaiter(observer, holder)
      expect(await locksOn(key)).toEqual([
        { pid: first.pid, objsubid: 2, mode: 'ExclusiveLock', granted: true }
      ])

      // 后来者排在 key 上: 等的是通告锁, 停在取锁的那条语句上
      pending.push(
        kunTx('test.locks.advisory.second', async ({ tx }) => {
          await lockAdvisory(tx, 'ratingStat', key)
        })
      )
      for (let i = 0; (await locksOn(key)).length < 2; i++) {
        if (i > 150) {
          throw new Error('等了 3 秒没有第二个会话排在 key 上')
        }
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      const [, queued] = await locksOn(key)
      expect(queued).toMatchObject({ granted: false, objsubid: 2 })
      const { rows } = await observer.query<{
        wait_event: string
        query: string
      }>('SELECT wait_event, query FROM pg_stat_activity WHERE pid = $1', [
        queued.pid
      ])
      expect(rows[0]).toMatchObject({
        wait_event: 'advisory',
        query: expect.stringContaining('pg_advisory_xact_lock')
      })

      // 别的键不用等
      await kunTx('test.locks.advisory.other', async ({ tx }) => {
        await lockAdvisory(tx, 'ratingStat', otherKey)
      })
    } finally {
      await holder.query('COMMIT')
      await Promise.allSettled(pending)
    }
    await Promise.all(pending)

    // 事务结束锁就没了。池里的连接都还开着, 会话级的锁会留在这里
    for (const lockKey of [key, otherKey, gateKey]) {
      expect(await locksOn(lockKey)).toEqual([])
    }
  })

  it('一组键的通告锁按键升序逐个取: 大的键被占住时, 小的键已经在手里', async () => {
    // 键不对应任何行; 取在 int4 的高位, 与别的用例里拿真实 id 当键的锁不相交
    const [low, high] = [1900000001, 1900000002]
    const namespace = ADVISORY_DOMAIN.ratingStat
    const [holder, observer] = [await connect(), await connect()]
    await holder.query('BEGIN')
    await holder.query('SELECT pg_advisory_xact_lock($1::int, $2::int)', [
      namespace,
      high
    ])

    // 传进去的顺序是降序
    const pending = kunTx('test.locks.advisory', async ({ tx }) => {
      await lockAdvisory(tx, 'ratingStat', [high, low])
    })
    const settled = Promise.allSettled([pending])
    const locksOf = (pid: number) =>
      observer.query<{ objid: number; granted: boolean }>(
        `SELECT objid::int4 AS objid, granted
         FROM pg_locks
         WHERE locktype = 'advisory' AND classid = $1 AND objsubid = 2
           AND pid = $2
         ORDER BY objid`,
        [namespace, pid]
      )
    let waiterPid: number
    try {
      const waiter = await waitForLockWaiter(observer, holder)
      waiterPid = waiter.pid
      expect((await locksOf(waiterPid)).rows).toEqual([
        { objid: low, granted: true },
        { objid: high, granted: false }
      ])
    } finally {
      await holder.query('COMMIT')
      await settled
    }
    await pending

    // 事务级: 提交之后这条连接上不留锁
    expect((await locksOf(waiterPid)).rows).toEqual([])
  })
})
