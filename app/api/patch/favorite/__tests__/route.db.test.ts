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
import { dbContractUrl, openDbContract } from '~/server/db/__tests__/dbContract'

// 事务级通告锁在真实 PostgreSQL 上的样子 (运行方式见 server/db/__tests__/dbContract.ts)。
// 三条点赞与收藏的写入、建群发任务都靠同一种写法串行化 (server/db/locks.ts 的 lockAdvisory):
// pg_advisory_xact_lock(域::int, id::int)。它们的单测全是 mock, 证明不了锁到底有没有拿到、
// 拿的是哪个重载、持有到什么时候、后来者是不是真的在等。这里拿收藏当金丝雀,
// 从路由入口驱动, 在 pg_locks (谁拿着、谁在等哪把锁) 与 pg_stat_activity (各会话停在哪条
// 语句上) 里看。pg_locks 分不出事务级与会话级的锁, 「事务级」 是从两件事合起来看的:
// 事务中途锁还在, 提交之后连接还开着而锁没了

const { verifyHeaderCookieMock } = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn()
}))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

// 两份缓存都在 Redis 里, 与这里要看的事无关
// 与真实现一样是 async: 路由对每个失效各自 .catch
vi.mock('~/app/api/patch/cache', () => ({
  invalidatePatchFavoriteCache: vi.fn(async () => undefined),
  invalidatePatchContentCache: vi.fn(async () => undefined)
}))

vi.mock('~/app/api/message/unread/cache', () => ({
  invalidateUnread: vi.fn(() => Promise.resolve())
}))

// 收藏的锁域 (server/db/locks.ts 的 ADVISORY_DOMAIN.favoriteFolder)。这里写字面量:
// 它是落在库的锁表里的数, 登记表里改了号等于换了一把锁, 要在这里红出来
const FAVORITE_LOCK_NAMESPACE = 481003

interface AdvisoryLock {
  pid: number
  classid: number
  objid: number
  objsubid: number
  mode: string
  granted: boolean
}

interface LockWaiter {
  pid: number
  wait_event: string | null
  query: string
}

describe.skipIf(!dbContractUrl)('favorite on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let PUT: typeof import('~/app/api/patch/favorite/route').PUT
  let kunTx: typeof import('~/server/db/tx').kunTx
  let createdUserIds: number[] = []
  const clients: pg.Client[] = []

  beforeAll(async () => {
    prisma = await openDbContract()
    ;({ PUT } = await import('~/app/api/patch/favorite/route'))
    ;({ kunTx } = await import('~/server/db/tx'))
  })

  afterEach(async () => {
    // 先收连接: 失败的用例可能还握着锁, 不收的话下面的删除会一直等
    await Promise.all(clients.splice(0).map((client) => client.end()))
    // Galgame、收藏夹、收藏关系、通知都随 user 级联
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
    createdUserIds = []
  })

  afterAll(async () => {
    await prisma?.$disconnect()
  })

  const connect = async () => {
    const client = new pg.Client({ connectionString: dbContractUrl })
    await client.connect()
    clients.push(client)
    return client
  }

  const newUser = async () => {
    const user = await prisma.user.create({
      data: {
        name: randomUUID().slice(0, 17),
        email: `${randomUUID()}@example.com`,
        password: 'hash'
      }
    })
    createdUserIds.push(user.id)
    return user
  }

  // 空库里各张表的自增 id 都从 1 起, 收藏夹 id 很容易与用户 id、Galgame id 撞上;
  // 撞上的话 「锁键是收藏夹 id」 这条断言分不清键是不是取错了列, 所以避开
  const newFolder = async (userId: number, avoid: number[]) => {
    for (;;) {
      // 公开收藏夹: 收藏进私密收藏夹不给作者发通知, 这里数的是通知
      const folder = await prisma.user_patch_favorite_folder.create({
        data: { name: randomUUID(), user_id: userId, is_public: true }
      })
      if (!avoid.includes(folder.id)) {
        return folder
      }
    }
  }

  // Galgame 属于 owner, 收藏的是 fan: 两人不同才会发通知
  const newScene = async () => {
    const [owner, fan] = [await newUser(), await newUser()]
    const patch = await prisma.patch.create({
      data: {
        unique_id: randomUUID().slice(0, 8),
        name: 'favorite lock canary',
        user_id: owner.id
      }
    })
    const taken = [owner.id, fan.id, patch.id]
    const folder = await newFolder(fan.id, taken)
    const otherFolder = await newFolder(fan.id, [...taken, folder.id])
    verifyHeaderCookieMock.mockResolvedValue({ uid: fan.id })
    return { owner, fan, patch, folder, otherFolder }
  }

  const setFavorite = async (
    folderId: number,
    patchId: number,
    isAdd: boolean
  ) => {
    const request = new Request('http://localhost/api/patch/favorite', {
      method: 'PUT',
      body: JSON.stringify({ patchId, folderId, isAdd })
    }) as unknown as Parameters<typeof PUT>[0]
    const response = await PUT(request)
    return response.json() as Promise<unknown>
  }

  const favoritesIn = (folderId: number) =>
    prisma.user_patch_favorite_folder_relation.count({
      where: { folder_id: folderId }
    })

  const noticesFor = (folderId: number) =>
    prisma.user_message.count({
      where: { type: 'favorite', link: { endsWith: `?folderId=${folderId}` } }
    })

  // 本库里的通告锁。两个 int 键的重载: classid 是第一个键, objid 是第二个, objsubid 为 2;
  // 单个 bigint 键的重载是 classid 高 32 位、objid 低 32 位、objsubid 为 1
  const advisoryLocks = async (observer: pg.Client) => {
    const { rows } = await observer.query<AdvisoryLock>(
      `SELECT pid, classid::int4 AS classid, objid::int4 AS objid,
              objsubid::int4 AS objsubid, mode, granted
       FROM pg_locks
       WHERE locktype = 'advisory'
         AND database = (
           SELECT oid FROM pg_database WHERE datname = current_database()
         )
       ORDER BY granted DESC, pid`
    )
    return rows
  }

  // 等到恰有 expected 个会话排在锁上。观察用的连接不开事务: pg_stat_activity 在同一个事务
  // 里读到的是第一次读取时的快照
  const waitForLockWaiters = async (observer: pg.Client, expected: number) => {
    const sessions = () =>
      observer.query<LockWaiter & { wait_event_type: string | null }>(
        `SELECT pid, wait_event_type, wait_event, left(query, 80) AS query
         FROM pg_stat_activity
         WHERE datname = current_database() AND pid <> pg_backend_pid()`
      )
    for (let i = 0; ; i++) {
      const { rows } = await sessions()
      const waiting = rows.filter((row) => row.wait_event_type === 'Lock')
      if (waiting.length === expected) {
        return waiting.map(({ pid, wait_event, query }) => ({
          pid,
          wait_event,
          query
        }))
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

  // 锁闸门: 另一条连接先占住 gate 指的那把锁, 等 fire 发出的请求全都排在锁上, 看完现场
  // (whileHeld) 再放行。于是这些请求确实是重叠的, 结果只取决于库怎么排它们
  const raceBehind = async <T>(
    gate: { text: string; values: number[] },
    fire: () => Promise<T>[],
    whileHeld: (
      waiters: LockWaiter[],
      observer: pg.Client
    ) => Promise<void> = async () => undefined
  ) => {
    const [holder, observer] = [await connect(), await connect()]
    await holder.query('BEGIN')
    await holder.query(gate.text, gate.values)

    const pending = fire()
    const settled = Promise.allSettled(pending)
    try {
      const waiters = await waitForLockWaiters(observer, pending.length)
      await whileHeld(waiters, observer)
    } finally {
      await holder.query('COMMIT')
      await settled
    }
    return { results: await Promise.all(pending), observer }
  }

  // 占住收藏夹这一行: 收藏关系的 INSERT 要对它做外键检查 (FOR KEY SHARE), 会停在这里。
  // 用来把一个已经拿到通告锁的收藏冻在事务中途
  const folderRowGate = (folderId: number) => ({
    text: 'SELECT 1 FROM user_patch_favorite_folder WHERE id = $1 FOR UPDATE',
    values: [folderId]
  })

  it('收藏拿的是 (481003, 收藏夹 id) 两个 int 键的通告锁: 事务走到后面的语句时仍在手里, 提交后连接上不留锁; 同一收藏夹的后来者排在它上面, 别的收藏夹不受牵连', async () => {
    const { patch, folder, otherFolder } = await newScene()
    const key = {
      classid: FAVORITE_LOCK_NAMESPACE,
      objid: folder.id,
      objsubid: 2,
      mode: 'ExclusiveLock'
    }

    const { results, observer } = await raceBehind(
      folderRowGate(folder.id),
      () => [
        setFavorite(folder.id, patch.id, true),
        setFavorite(folder.id, patch.id, true)
      ],
      async (waiters, observer) => {
        const locks = await advisoryLocks(observer)
        expect(locks.map(({ pid: _pid, ...lock }) => lock)).toEqual([
          { ...key, granted: true },
          { ...key, granted: false }
        ])

        // 拿到锁的会话已经走到事务里后面的语句 (停在闸门占着的行上), 锁仍在它手里:
        // 锁不是随取锁那条语句结束的。另一个会话等的正是这把通告锁
        const [granted, queued] = locks.map(({ pid }) =>
          waiters.find((waiter) => waiter.pid === pid)
        )
        expect(granted).toMatchObject({
          wait_event: expect.not.stringMatching(/^advisory$/),
          query: expect.not.stringContaining('pg_advisory_xact_lock')
        })
        expect(queued).toMatchObject({
          wait_event: 'advisory',
          query: expect.stringContaining('pg_advisory_xact_lock')
        })

        // 锁键细到收藏夹: 同一用户、同一 Galgame 在另一个收藏夹上的收藏不用等。
        // 这一步若超时, 先看被冻住的那个收藏是不是已经写过 Galgame 这一行: 它停在
        // 外键检查上, 而收藏数的触发器排在外键检查之后 (触发器按名字的字节序执行,
        // RI_ConstraintTrigger_* 在 patch_favorite_count_trg 之前), 所以此刻还没有动那一行
        await expect(
          setFavorite(otherFolder.id, patch.id, true)
        ).resolves.toEqual({
          added: true,
          isFavorite: true
        })
      }
    )

    // 两次都是「收藏」: 后来者等到先行者提交才拿到锁, 插入撞上已提交的那一行, count 为 0。
    // 双击不会再像 toggle 那样回到原状。通知只有一条在这里分不出 count 门: 锁把两次串行化,
    // createDedupMessage 按全字段去重也会挡住第二条; count 门由单测 (route.test.ts) 钉住
    expect(results).toEqual([
      { added: true, isFavorite: true },
      { added: true, isFavorite: true }
    ])
    await expect(favoritesIn(folder.id)).resolves.toBe(1)
    await expect(noticesFor(folder.id)).resolves.toBe(1)
    await expect(favoritesIn(otherFolder.id)).resolves.toBe(1)

    // 事务结束锁就没了。池里的连接都还开着, 会话级的锁会留在这里
    await expect(advisoryLocks(observer)).resolves.toEqual([])
  })

  it('同一 (收藏夹, Galgame) 上 5 个并发收藏都排在手工占住的同一把锁后面, 放行后只有第一个真的加入: 留下一行、一条通知', async () => {
    const { patch, folder } = await newScene()

    // 闸门就是这把锁本身, 按 (int, int) 的写法手工占住。应用取的若不是同一把
    // (域不对、键不对、走了 bigint 的重载), 这 5 个请求不会排在它后面
    const { results } = await raceBehind(
      {
        text: 'SELECT pg_advisory_xact_lock($1::int, $2::int)',
        values: [FAVORITE_LOCK_NAMESPACE, folder.id]
      },
      () =>
        Array.from({ length: 5 }, () => setFavorite(folder.id, patch.id, true)),
      async (waiters) => {
        expect(waiters.map((waiter) => waiter.wait_event)).toEqual(
          Array.from({ length: 5 }, () => 'advisory')
        )
      }
    )

    expect(results).toEqual(
      Array.from({ length: 5 }, () => ({ added: true, isFavorite: true }))
    )
    await expect(favoritesIn(folder.id)).resolves.toBe(1)
    await expect(noticesFor(folder.id)).resolves.toBe(1)
  })

  // 不拿通告锁、只靠 count 门控的写法放进与第一条用例相同的闸门: 两个事务都插入, 后到的那个
  // 在 ON CONFLICT 上等先到的提交, 之后什么也不做, count 为 0。没有锁时路由里的「count 为 0
  // 不发通知」靠的就是这一点。这只是去锁所需真库契约 (T54 切片 4) 的一例, 不足以据此删锁
  it('不拿锁时并发的两次收藏: 只有一个 count 为 1, 另一个在唯一约束上等它提交后得到 0', async () => {
    const { patch, folder } = await newScene()

    const addWithoutLock = () =>
      kunTx('favorite.set.unlocked', async ({ tx }) => {
        const { count } =
          await tx.user_patch_favorite_folder_relation.createMany({
            data: { folder_id: folder.id, patch_id: patch.id },
            skipDuplicates: true
          })
        return { count }
      })

    const { results } = await raceBehind(folderRowGate(folder.id), () => [
      addWithoutLock(),
      addWithoutLock()
    ])

    expect(results).toContainEqual({ count: 1 })
    expect(results).toContainEqual({ count: 0 })
    await expect(favoritesIn(folder.id)).resolves.toBe(1)
  })

  // 并发契约: 同一 (收藏夹, Galgame) 上的并发请求由关系表的复合唯一约束排队 (ON CONFLICT DO
  // NOTHING 等未提交的冲突行结束, DELETE 等别人删着的行提交后重新判断), count 为 1 的事务
  // 一个接一个提交, 所以「通知条数 = 关系行数」不靠通告锁也成立。闸门把先到的请求冻在关系行
  // 已写、还没提交的位置: 收藏写通知时对作者做外键检查, 停在占住的作者 user 行上; 取消收藏
  // 删通知, 停在占住的那条通知上。等每个请求要么返回、要么排在锁上, 再放行。哪个先到由调度
  // 决定, 断言只写与先后无关的不变量
  const ownerRowGate = (ownerId: number) => ({
    text: 'SELECT 1 FROM "user" WHERE id = $1 FOR UPDATE',
    values: [ownerId]
  })

  const noticeRowGate = async (folderId: number) => {
    const notice = await prisma.user_message.findFirstOrThrow({
      where: { type: 'favorite', link: { endsWith: `?folderId=${folderId}` } },
      select: { id: true }
    })
    return {
      text: 'SELECT 1 FROM user_message WHERE id = $1 FOR UPDATE',
      values: [notice.id]
    }
  }

  // 等到每个请求要么已经返回、要么排在锁上 (取消收藏起点未收藏时什么也不写, 不会停下)。
  // 数的是本库里所有在等锁的会话: 各文件逐个跑 (--no-file-parallelism)
  const raceSettling = async <T>(
    gate: { text: string; values: number[] },
    fire: () => Promise<T>[]
  ) => {
    const [holder, observer] = [await connect(), await connect()]
    await holder.query('BEGIN')
    await holder.query(gate.text, gate.values)

    const pending = fire()
    let returned = 0
    const settled = Promise.allSettled(
      pending.map((request) =>
        request.finally(() => {
          returned += 1
        })
      )
    )
    try {
      for (let i = 0; ; i++) {
        const { rows } = await observer.query<{ waiting: number }>(
          `SELECT count(*)::int AS waiting
           FROM pg_stat_activity
           WHERE datname = current_database()
             AND pid <> pg_backend_pid()
             AND wait_event_type = 'Lock'`
        )
        if (rows[0].waiting + returned === pending.length) {
          break
        }
        if (i > 150) {
          throw new Error(
            `等了 3 秒: ${rows[0].waiting} 个排在锁上、${returned} 个已返回, 共 ${pending.length} 个`
          )
        }
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
    } finally {
      await holder.query('COMMIT')
      await settled
    }
    return Promise.all(pending)
  }

  it('两路并发收藏: 一行、一条通知', async () => {
    const { owner, patch, folder } = await newScene()

    const results = await raceSettling(ownerRowGate(owner.id), () => [
      setFavorite(folder.id, patch.id, true),
      setFavorite(folder.id, patch.id, true)
    ])

    expect(results).toEqual([
      { added: true, isFavorite: true },
      { added: true, isFavorite: true }
    ])
    await expect(favoritesIn(folder.id)).resolves.toBe(1)
    await expect(noticesFor(folder.id)).resolves.toBe(1)
  })

  it('两路并发取消收藏 (起点已收藏): 关系行与通知都没了', async () => {
    const { patch, folder } = await newScene()
    await setFavorite(folder.id, patch.id, true)

    const results = await raceSettling(await noticeRowGate(folder.id), () => [
      setFavorite(folder.id, patch.id, false),
      setFavorite(folder.id, patch.id, false)
    ])

    expect(results).toEqual([
      { added: false, isFavorite: false },
      { added: false, isFavorite: false }
    ])
    await expect(favoritesIn(folder.id)).resolves.toBe(0)
    await expect(noticesFor(folder.id)).resolves.toBe(0)
  })

  // 两种先后都合法: 先收藏后取消是 0 行, 先取消后收藏是 1 行; 通知跟着关系行走
  it.each([
    ['未收藏', false],
    ['已收藏', true]
  ])(
    '并发的收藏与取消收藏 (起点%s): 末态是某一种串行顺序的结果, 通知数等于关系行数',
    async (_label, favoritedBefore) => {
      const { owner, patch, folder } = await newScene()
      if (favoritedBefore) {
        await setFavorite(folder.id, patch.id, true)
      }
      const gate = favoritedBefore
        ? await noticeRowGate(folder.id)
        : ownerRowGate(owner.id)

      const results = await raceSettling(gate, () => [
        setFavorite(folder.id, patch.id, true),
        setFavorite(folder.id, patch.id, false)
      ])

      expect(results[0]).toEqual({ added: true, isFavorite: true })
      expect(results[1]).toMatchObject({ added: false })
      const rows = await favoritesIn(folder.id)
      expect([0, 1]).toContain(rows)
      await expect(noticesFor(folder.id)).resolves.toBe(rows)
    }
  )

  // count 门的守护。收藏的通知有 createDedupMessage 的全字段去重兜着, 上面几例去掉 count 门
  // 也红不了; 去重兜不住的是通知已经不在了的时候: 作者把已读通知清掉 (DELETE
  // /api/message/read) 之后, 重试或另一个标签页再发一次收藏, 关系行没变, 不该再给作者发一条
  it('已收藏、通知已被清掉: 两路并发的收藏都是空操作, 不重发通知', async () => {
    const { patch, folder } = await newScene()
    await setFavorite(folder.id, patch.id, true)
    await prisma.user_message.deleteMany({
      where: { type: 'favorite', link: { endsWith: `?folderId=${folder.id}` } }
    })

    const results = await Promise.all([
      setFavorite(folder.id, patch.id, true),
      setFavorite(folder.id, patch.id, true)
    ])

    expect(results).toEqual([
      { added: true, isFavorite: true },
      { added: true, isFavorite: true }
    ])
    await expect(favoritesIn(folder.id)).resolves.toBe(1)
    await expect(noticesFor(folder.id)).resolves.toBe(0)
  })
})
