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
import { kunSql, kunTables } from '~/prisma/builder'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract
} from '~/server/db/__tests__/dbContract'
import { kunCount, kunExisting } from '~/server/db/rows'
import type { KunTx } from '~/prisma/index'

// 萌萌点的唯一写者与流水在真实 PostgreSQL 上的结果 (运行方式见 server/db/__tests__/dbContract.ts)。
// 余额语句的形状与流水 INSERT 紧随其后由 account.sql.test.ts 钉住 (不连库); 这里看两者合起来
// 落库之后的样子: 每次经 kunTx 调写者, 余额的变化与新增的那一行流水对得上; 守卫落空、余额
// 不足、改名撞唯一索引时余额与流水都不动; 并发下只有胜出者记一行; 删号时流水随 user 级联。
// 用例建的用户余额都从 0 起、只经写者改 (先给钱也走后台调分), 所以每个用例结束时整张表都要满足
// moemoepoint = SUM(delta), 不需要期初结转

const { CHECK_IN } = vi.hoisted(() => ({ CHECK_IN: 5 }))

vi.mock('~/utils/random', () => ({ randomNormalInt: () => CHECK_IN }))

// 会话的同时等锁数。每个事务都占着池里的一条连接等锁, 连接池上限是 10
const CONCURRENCY = 8

const USERNAME_TAKEN = '您的用户名已经有人注册了, 请修改'

type Account = typeof import('~/server/points/account')

describe.skipIf(!dbContractUrl)('萌萌点流水 (真实 PostgreSQL)', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let kunTx: typeof import('~/server/db/tx').kunTx
  let account: Account
  let createdUserIds: number[] = []
  const clients: pg.Client[] = []

  beforeAll(async () => {
    prisma = await openDbContract()
    // prisma/index 要等 openDbContract 设好连接串之后才能加载
    ;({ kunTx } = await import('~/server/db/tx'))
    account = await import('~/server/points/account')
  })

  // 余额与流水的总账: 应当返回 0 行 (与 db/migrations/0032 文件头的核对语句同义)
  const driftedUsers = () =>
    prisma.query(
      kunSql`
        SELECT u.id
        FROM "user" u
        LEFT JOIN (
          SELECT user_id, SUM(delta) AS total FROM point_ledger GROUP BY user_id
        ) l ON l.user_id = u.id
        WHERE u.moemoepoint <> COALESCE(l.total, 0)
      `
        .returnsRow({ id: kunTables.user.columns.id })
        .build()
    )

  afterEach(async () => {
    // 先收连接: 失败的用例可能还握着行锁, 不收的话下面的删除会一直等
    await Promise.all(clients.splice(0).map((client) => client.end()))
    const drifted = await driftedUsers()
    // 流水随 user 级联
    await prisma.orm.public.user
      .where((user) => user.id.in(createdUserIds))
      .deleteAndCount()
    createdUserIds = []
    expect(drifted, '每个用例结束时余额都应等于流水之和').toEqual([])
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

  const newUser = async () => {
    const user = await prisma.orm.public.user
      .select('id', 'name', 'moemoepoint')
      .create({
        name: randomUUID().slice(0, 17),
        email: `${randomUUID()}@example.com`,
        password: 'hash'
      })
    createdUserIds.push(user.id)
    expect(user.moemoepoint).toBe(0)
    return user
  }

  // 在一个事务里调写者, 写者的返回值原样交回; 事务没提交就抛错。守卫落空 (返回 false /
  // claimed: false) 时调用点会 fail 回滚, 这里照样提交: 看的是写者自己在 count 为 0 时不写流水,
  // 不靠调用点的回滚兜住
  const inTx = async (run: (tx: KunTx) => Promise<unknown>) => {
    const result = await kunTx('points.ledger.db-test', async ({ tx }) => ({
      value: await run(tx)
    }))
    if (typeof result === 'string') {
      throw new Error(result)
    }
    return result.value
  }

  // 先给钱: 走后台调分, 这样它自己也有一行流水, 总账照样对得上
  const fund = async (uid: number, amount: number) => {
    await inTx((tx) => account.adjustPoints(tx, uid, amount))
  }

  const stateOf = (id: number) =>
    prisma.orm.public.user
      .where({ id })
      .select('name', 'moemoepoint', 'daily_image_count')
      .firstOrThrow()

  const lastLedgerId = async () => {
    const { newest } = await prisma.orm.public.point_ledger.aggregate(
      (entry) => ({ newest: entry.max('id') })
    )
    return newest ?? 0
  }

  // 某个时刻之后写进去的流水, 按写入先后
  const ledgerSince = (afterId: number, where: { user_id?: number } = {}) =>
    prisma.orm.public.point_ledger
      .where(where)
      .where((entry) => entry.id.gt(afterId))
      .select('user_id', 'delta', 'reason')
      .orderBy((entry) => entry.id.asc())
      .all()

  const ledgerOf = (uid: number) =>
    prisma.orm.public.point_ledger
      .where({ user_id: uid })
      .select('delta', 'reason')
      .orderBy((entry) => entry.id.asc())
      .all()

  // 等到恰有 expected 个会话排在锁上。观察用的连接不开事务: pg_stat_activity 在同一个事务
  // 里读到的是第一次读取时的快照
  const waitForLockWaiters = async (observer: pg.Client, expected: number) => {
    const sessions = () =>
      observer.query<{
        pid: number
        wait_event_type: string | null
        query: string
      }>(
        `SELECT pid, wait_event_type, left(query, 60) AS query
         FROM pg_stat_activity
         WHERE datname = current_database() AND pid <> pg_backend_pid()`
      )
    for (let i = 0; ; i++) {
      const { rows } = await sessions()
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

  // 锁闸门: 另一条连接先占住这一行, 等 fire 发出的余额语句全都排在行锁后面再放行。
  // 于是每条语句的快照都早于第一个胜出者的提交, 谁胜出只取决于库拿到锁之后怎么重新求值
  const raceBehindRowLock = async <T>(
    uid: number,
    fire: () => Promise<T>[]
  ) => {
    const [holder, observer] = [await connect(), await connect()]
    await holder.query('BEGIN')
    await holder.query('SELECT 1 FROM "user" WHERE id = $1 FOR UPDATE', [uid])

    const pending = fire()
    const settled = Promise.allSettled(pending)
    try {
      await waitForLockWaiters(observer, pending.length)
    } finally {
      await holder.query('COMMIT')
      await settled
    }
    return Promise.all(pending)
  }

  describe('每个写者经 kunTx 调用: 余额变了多少, 就恰好多一行同样差值的流水', () => {
    const cases: Array<{
      writer: string
      funded: number
      run: (tx: KunTx, uid: number) => Promise<unknown>
      returns: unknown
      delta: number
      reason: string
    }> = [
      {
        writer: 'creditPoints resource_publish',
        funded: 0,
        run: (tx, uid) => account.creditPoints(tx, uid, 'resource_publish'),
        returns: undefined,
        delta: 3,
        reason: 'resource_publish'
      },
      {
        writer: 'creditPoints like_received',
        funded: 0,
        run: (tx, uid) => account.creditPoints(tx, uid, 'like_received'),
        returns: undefined,
        delta: 1,
        reason: 'like_received'
      },
      {
        writer: 'reverseCredit (没有可抵消的加分, 余额可以因此为负)',
        funded: 0,
        run: (tx, uid) => account.reverseCredit(tx, uid, 'like_received'),
        returns: undefined,
        delta: -1,
        reason: 'like_revoked'
      },
      {
        writer: 'creditGalgamePublish',
        funded: 0,
        run: (tx, uid) => account.creditGalgamePublish(tx, uid),
        returns: undefined,
        delta: 3,
        reason: 'galgame_publish'
      },
      {
        writer: 'claimCheckIn',
        funded: 0,
        run: (tx, uid) => account.claimCheckIn(tx, uid),
        returns: { claimed: true, amount: CHECK_IN },
        delta: CHECK_IN,
        reason: 'check_in'
      },
      {
        writer: 'spendOnRename',
        funded: 30,
        run: (tx, uid) =>
          account.spendOnRename(tx, uid, randomUUID().slice(0, 17)),
        returns: true,
        delta: -30,
        reason: 'rename'
      },
      {
        writer: 'spendOnConversation',
        funded: 20,
        run: (tx, uid) => account.spendOnConversation(tx, uid),
        returns: true,
        delta: -10,
        reason: 'conversation'
      },
      {
        writer: 'spendOnShopOrder',
        funded: 6,
        run: (tx, uid) => account.spendOnShopOrder(tx, uid, 6),
        returns: true,
        delta: -6,
        reason: 'shop_purchase'
      },
      {
        writer: 'adjustPoints 加',
        funded: 0,
        run: (tx, uid) => account.adjustPoints(tx, uid, 40),
        returns: 40,
        delta: 40,
        reason: 'admin_adjust'
      },
      {
        writer: 'adjustPoints 减到负数',
        funded: 5,
        run: (tx, uid) => account.adjustPoints(tx, uid, -12),
        returns: -7,
        delta: -12,
        reason: 'admin_adjust'
      }
    ]

    it.each(cases)(
      '$writer: 差值 $delta, 原因 $reason',
      async ({ funded, run, returns, delta, reason }) => {
        const user = await newUser()
        if (funded) {
          await fund(user.id, funded)
        }
        const before = await stateOf(user.id)
        const watermark = await lastLedgerId()
        const startedAt = Date.now()

        await expect(inTx((tx) => run(tx, user.id))).resolves.toEqual(returns)

        expect((await stateOf(user.id)).moemoepoint).toBe(
          before.moemoepoint + delta
        )
        const written = await prisma.orm.public.point_ledger
          .where((entry) => entry.id.gt(watermark))
          .select('user_id', 'delta', 'reason', 'created')
          .all()
        expect(written).toEqual([
          { user_id: user.id, delta, reason, created: expect.any(Date) }
        ])
        // created 由客户端按 UTC 墙钟填, 读回来是同一个时刻 (不是差了时区的那个)
        expect(Math.abs(written[0].created.getTime() - startedAt)).toBeLessThan(
          60_000
        )
      }
    )

    it('发布 Galgame 的奖励与当日图片计数同进同退', async () => {
      const user = await newUser()

      await inTx((tx) => account.creditGalgamePublish(tx, user.id))

      await expect(stateOf(user.id)).resolves.toMatchObject({
        moemoepoint: 3,
        daily_image_count: 1
      })
    })

    it('adjustPoints 差值为 0: 余额不变, 不记流水', async () => {
      const user = await newUser()
      const watermark = await lastLedgerId()

      await expect(
        inTx((tx) => account.adjustPoints(tx, user.id, 0))
      ).resolves.toBe(0)

      await expect(ledgerSince(watermark)).resolves.toEqual([])
    })

    it('revokeCredits: 每个作者一行 (收回几份就是几份的合计), 按 uid 升序写', async () => {
      const [first, second] = [await newUser(), await newUser()]
      const watermark = await lastLedgerId()

      await expect(
        inTx((tx) =>
          account.revokeCredits(tx, 'resource_publish', [
            second.id,
            first.id,
            second.id
          ])
        )
      ).resolves.toEqual([first.id, second.id])

      await expect(ledgerSince(watermark)).resolves.toEqual([
        { user_id: first.id, delta: -3, reason: 'resource_publish_revoked' },
        { user_id: second.id, delta: -6, reason: 'resource_publish_revoked' }
      ])
      expect((await stateOf(first.id)).moemoepoint).toBe(-3)
      expect((await stateOf(second.id)).moemoepoint).toBe(-6)
    })

    it('拿顶层 prisma 调用: 抛错, 余额与流水都不动', async () => {
      const user = await newUser()
      const watermark = await lastLedgerId()

      await expect(
        account.creditPoints(prisma, user.id, 'like_received')
      ).rejects.toThrow('事务客户端')
      await expect(account.adjustPoints(prisma, user.id, 5)).rejects.toThrow(
        '事务客户端'
      )

      expect((await stateOf(user.id)).moemoepoint).toBe(0)
      await expect(ledgerSince(watermark)).resolves.toEqual([])
    })
  })

  describe('取消点赞抵消近期的那行「被点赞」', () => {
    const like = (uid: number) =>
      inTx((tx) => account.creditPoints(tx, uid, 'like_received'))
    const unlike = (uid: number) =>
      inTx((tx) => account.reverseCredit(tx, uid, 'like_received'))

    it('只删自己名下最近的一行「被点赞」: 别的原因、别人的流水不动', async () => {
      const [author, other] = [await newUser(), await newUser()]
      await like(author.id)
      await like(author.id)
      await like(other.id)
      await inTx((tx) => account.claimCheckIn(tx, author.id))
      const [first] = await prisma.orm.public.point_ledger
        .where({ user_id: author.id })
        .select('id')
        .orderBy((entry) => entry.id.asc())
        .all()

      await unlike(author.id)

      expect((await stateOf(author.id)).moemoepoint).toBe(1 + CHECK_IN)
      const left = await prisma.orm.public.point_ledger
        .where({ user_id: author.id })
        .select('id', 'reason')
        .orderBy((entry) => entry.id.asc())
        .all()
      expect(left).toEqual([
        { id: first.id, reason: 'like_received' },
        { id: expect.any(Number), reason: 'check_in' }
      ])
      await expect(ledgerOf(other.id)).resolves.toEqual([
        { delta: 1, reason: 'like_received' }
      ])
    })

    it('数值与现行奖励不同的旧行不拿来抵 (总账仍然对得上)', async () => {
      const user = await newUser()
      kunExisting(
        await prisma.orm.public.user
          .where({ id: user.id })
          .select('id')
          .updateFirst({ moemoepoint: 2 })
      )
      await prisma.orm.public.point_ledger.create({
        user_id: user.id,
        delta: 2,
        reason: 'like_received'
      })

      await unlike(user.id)

      expect((await stateOf(user.id)).moemoepoint).toBe(1)
      await expect(ledgerOf(user.id)).resolves.toEqual([
        { delta: 2, reason: 'like_received' },
        { delta: -1, reason: 'like_revoked' }
      ])
    })

    // 查找排在余额语句之后: 后到的取消在 user 行锁上等, 拿到锁之后才找, 看得见先到者删掉的行
    it(`${CONCURRENCY} 个并发的取消各抵一行, 不会选中同一行`, async () => {
      const user = await newUser()
      for (let i = 0; i < CONCURRENCY - 1; i++) {
        await like(user.id)
      }

      await raceBehindRowLock(user.id, () =>
        Array.from({ length: CONCURRENCY }, () => unlike(user.id))
      )

      // 只有 CONCURRENCY - 1 行可抵, 剩下的一个照常记一行
      expect((await stateOf(user.id)).moemoepoint).toBe(-1)
      await expect(ledgerOf(user.id)).resolves.toEqual([
        { delta: -1, reason: 'like_revoked' }
      ])
    })
  })

  describe('守卫落空: 余额与流水都不动', () => {
    it.each([
      {
        writer: 'spendOnRename (余额 29 < 门槛 30)',
        funded: 29,
        run: (tx: KunTx, uid: number) =>
          account.spendOnRename(tx, uid, randomUUID().slice(0, 17))
      },
      {
        writer: 'spendOnConversation (余额 19 < 门槛 20)',
        funded: 19,
        run: (tx: KunTx, uid: number) => account.spendOnConversation(tx, uid)
      },
      {
        writer: 'spendOnShopOrder (余额 5 < 价格 6)',
        funded: 5,
        run: (tx: KunTx, uid: number) => account.spendOnShopOrder(tx, uid, 6)
      }
    ])('$writer', async ({ funded, run }) => {
      const user = await newUser()
      await fund(user.id, funded)
      const watermark = await lastLedgerId()

      await expect(inTx((tx) => run(tx, user.id))).resolves.toBe(false)

      await expect(stateOf(user.id)).resolves.toMatchObject({
        name: user.name,
        moemoepoint: funded
      })
      await expect(ledgerSince(watermark)).resolves.toEqual([])
    })

    it('改成自己现在的名字: name 守卫落空, 不扣也不记', async () => {
      const user = await newUser()
      await fund(user.id, 40)
      const watermark = await lastLedgerId()

      await expect(
        inTx((tx) => account.spendOnRename(tx, user.id, user.name))
      ).resolves.toBe(false)

      expect((await stateOf(user.id)).moemoepoint).toBe(40)
      await expect(ledgerSince(watermark)).resolves.toEqual([])
    })

    it('今天已经签到过: 第二次不加分, 也不记第二行', async () => {
      const user = await newUser()
      const claim = () => inTx((tx) => account.claimCheckIn(tx, user.id))

      await expect(claim()).resolves.toEqual({
        claimed: true,
        amount: CHECK_IN
      })
      await expect(claim()).resolves.toEqual({
        claimed: false,
        amount: CHECK_IN
      })

      expect((await stateOf(user.id)).moemoepoint).toBe(CHECK_IN)
      await expect(ledgerOf(user.id)).resolves.toEqual([
        { delta: CHECK_IN, reason: 'check_in' }
      ])
    })

    // 撞唯一索引时事务已经中止, 回调里接不住: 改名路由交给 kunTx 的 violations 翻译。
    // name 的 @unique 管完全同名, 迁移 0018 的 lower(name) 索引管只差大小写
    it.each([
      { collision: '完全同名', spell: (name: string) => name },
      {
        collision: '只差大小写',
        spell: (name: string) => name.toUpperCase()
      }
    ])(
      '改名撞唯一索引 ($collision): 回「已被注册」, 余额、名字与流水都不动',
      async ({ spell }) => {
        const [holder, renamer] = [await newUser(), await newUser()]
        await fund(renamer.id, 40)
        const watermark = await lastLedgerId()

        await expect(
          kunTx(
            'points.ledger.db-test.rename',
            async ({ tx }) => {
              await account.spendOnRename(tx, renamer.id, spell(holder.name))
            },
            { violations: { unique: USERNAME_TAKEN } }
          )
        ).resolves.toBe(USERNAME_TAKEN)

        await expect(stateOf(renamer.id)).resolves.toMatchObject({
          name: renamer.name,
          moemoepoint: 40
        })
        await expect(ledgerSince(watermark)).resolves.toEqual([])
      }
    )
  })

  describe('并发', () => {
    it(`同一用户 ${CONCURRENCY} 个并发签到都排在行锁后面: 恰好一个领到, 只记一行 check_in`, async () => {
      const user = await newUser()

      const results = await raceBehindRowLock(user.id, () =>
        Array.from({ length: CONCURRENCY }, () =>
          inTx(async (tx) => (await account.claimCheckIn(tx, user.id)).claimed)
        )
      )

      expect(results.filter((claimed) => claimed === true)).toHaveLength(1)
      expect(results.filter((claimed) => claimed === false)).toHaveLength(
        CONCURRENCY - 1
      )
      expect((await stateOf(user.id)).moemoepoint).toBe(CHECK_IN)
      await expect(ledgerOf(user.id)).resolves.toEqual([
        { delta: CHECK_IN, reason: 'check_in' }
      ])
    })

    it('余额 10, 两个并发的商店扣费各 6: 恰好一个扣成, 只记一行, 余额 4', async () => {
      const user = await newUser()
      await fund(user.id, 10)

      const results = await raceBehindRowLock(user.id, () => [
        inTx((tx) => account.spendOnShopOrder(tx, user.id, 6)),
        inTx((tx) => account.spendOnShopOrder(tx, user.id, 6))
      ])

      expect(results).toHaveLength(2)
      expect(results).toContain(true)
      expect(results).toContain(false)
      expect((await stateOf(user.id)).moemoepoint).toBe(4)
      await expect(ledgerOf(user.id)).resolves.toEqual([
        { delta: 10, reason: 'admin_adjust' },
        { delta: -6, reason: 'shop_purchase' }
      ])
    })
  })

  it('一串混合的写入之后, 每个用户的余额都等于流水之和', async () => {
    const [alice, bob, carol] = [
      await newUser(),
      await newUser(),
      await newUser()
    ]
    const charge = (run: (tx: KunTx) => Promise<boolean>) =>
      expect(inTx(run)).resolves.toBe(true)

    await fund(alice.id, 50)
    await charge(
      async (tx) => (await account.claimCheckIn(tx, alice.id)).claimed
    )
    await charge((tx) =>
      account.spendOnRename(tx, alice.id, randomUUID().slice(0, 17))
    )
    await charge((tx) => account.spendOnConversation(tx, alice.id))
    await charge((tx) => account.spendOnShopOrder(tx, alice.id, 4))
    // 余额不足: 这一笔不扣也不记
    await expect(
      inTx((tx) => account.spendOnShopOrder(tx, alice.id, 1000))
    ).resolves.toBe(false)

    await inTx(async (tx) => {
      await account.creditPoints(tx, bob.id, 'like_received')
      await account.creditPoints(tx, bob.id, 'like_received')
      await account.reverseCredit(tx, bob.id, 'like_received')
      await account.creditGalgamePublish(tx, bob.id)
      await account.creditPoints(tx, carol.id, 'resource_publish')
      await account.creditPoints(tx, carol.id, 'resource_publish')
    })
    await inTx((tx) =>
      account.revokeCredits(tx, 'resource_publish', [
        carol.id,
        bob.id,
        carol.id
      ])
    )
    await inTx((tx) => account.adjustPoints(tx, carol.id, -7))

    // 50 + 5 - 30 - 10 - 4
    expect((await stateOf(alice.id)).moemoepoint).toBe(11)
    // 1 + 1 - 1 + 3 - 3
    expect((await stateOf(bob.id)).moemoepoint).toBe(1)
    // 3 + 3 - 6 - 7
    expect((await stateOf(carol.id)).moemoepoint).toBe(-7)
    await expect(driftedUsers()).resolves.toEqual([])
    await expect(ledgerOf(alice.id)).resolves.toEqual([
      { delta: 50, reason: 'admin_adjust' },
      { delta: CHECK_IN, reason: 'check_in' },
      { delta: -30, reason: 'rename' },
      { delta: -10, reason: 'conversation' },
      { delta: -4, reason: 'shop_purchase' }
    ])
  })

  it('删号时流水随 user 级联删除, 别人的流水不动', async () => {
    const [leaving, staying] = [await newUser(), await newUser()]
    await fund(leaving.id, 30)
    await fund(staying.id, 30)
    await inTx((tx) => account.claimCheckIn(tx, leaving.id))
    expect(await ledgerOf(leaving.id)).toHaveLength(2)

    kunExisting(
      await prisma.orm.public.user
        .where({ id: leaving.id })
        .select('id')
        .deleteFirst()
    )

    await expect(
      kunCount(prisma.orm.public.point_ledger.where({ user_id: leaving.id }))
    ).resolves.toBe(0)
    await expect(ledgerOf(staying.id)).resolves.toEqual([
      { delta: 30, reason: 'admin_adjust' }
    ])
  })
})
