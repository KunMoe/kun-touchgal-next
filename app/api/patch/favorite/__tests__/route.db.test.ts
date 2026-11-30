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

// 收藏 / 取消收藏在真实 PostgreSQL 上的并发契约 (运行方式见 server/db/__tests__/dbContract.ts)。
// 请求带期望状态 isAdd, 事务内的通知增删只在关系行的 count 为 1 时做。同一 (收藏夹, Galgame)
// 上的并发请求由关系表的复合唯一约束排队 (ON CONFLICT DO NOTHING 等未提交的冲突行结束, DELETE
// 等别人删着的行提交后重新判断, 未提交的插入对 DELETE 不可见), count 为 1 的事务一个接一个
// 提交, 所以「通知条数 = 关系行数」不靠通告锁也成立。mock 测不到这一层, 这里从路由入口驱动、
// 在库里看结果。
//
// 写法: 闸门把先到的请求冻在关系行已写、还没提交的位置 —— 收藏写通知时对作者做外键检查,
// 停在占住的作者 user 行上; 取消收藏删通知, 停在占住的那条通知上。请求一个一个发: 前一个
// 停在锁上 (或已经返回) 之后才发下一个, 先后是确定的。全部停下之后放行。每种先后的末态都由
// 上面的库语义定死, 逐例写出; 不论哪种, 通知数都跟着关系行走。
// 退役的 481003 通告锁 (收藏夹 id 为键) 由第三条连接全程占着: 收藏要是还取它, 放行之后仍停在
// 它上面, 用例超时变红。它的键比 (收藏夹, Galgame) 粗, 去掉之后同一收藏夹里不同 Galgame 的
// 收藏也并行了, 有一例看这一种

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

// 退役的收藏锁域 (server/db/locks.ts 的 RETIRED_ADVISORY_DOMAIN.favoriteFolder)。写字面量:
// 从登记表读的话, 有人把它挪回在用的域, 这里取到 undefined, 传进库里是 NULL;
// pg_advisory_xact_lock 是 STRICT 函数, 什么也不锁, 用例照样全绿
const RETIRED_FAVORITE_LOCK_NAMESPACE = 481003

describe.skipIf(!dbContractUrl)('favorite on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let PUT: typeof import('~/app/api/patch/favorite/route').PUT
  let createdUserIds: number[] = []
  const clients: pg.Client[] = []

  beforeAll(async () => {
    prisma = await openDbContract()
    ;({ PUT } = await import('~/app/api/patch/favorite/route'))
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

  // Galgame 属于 owner, 收藏的是 fan: 两人不同才会发通知。公开收藏夹: 收藏进私密收藏夹不给
  // 作者发通知, 这里数的是通知
  const newScene = async () => {
    const [owner, fan] = [await newUser(), await newUser()]
    const patch = await prisma.patch.create({
      data: {
        unique_id: randomUUID().slice(0, 8),
        name: 'favorite contract',
        user_id: owner.id
      }
    })
    const folder = await prisma.user_patch_favorite_folder.create({
      data: { name: randomUUID(), user_id: fan.id, is_public: true }
    })
    verifyHeaderCookieMock.mockResolvedValue({ uid: fan.id })
    return { owner, patch, folder }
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

  // 等到 expected 个请求要么已经返回、要么排在锁上。观察用的连接不开事务: pg_stat_activity
  // 在同一个事务里读到的是第一次读取时的快照。数的是本库里所有在等锁的会话 (占着退役锁的
  // 连接自己不等): 各文件逐个跑 (--no-file-parallelism), 此刻库里只有这个用例的会话
  const waitUntilParked = async (
    observer: pg.Client,
    expected: number,
    returned: () => number
  ) => {
    for (let i = 0; ; i++) {
      const { rows } = await observer.query<{ waiting: number }>(
        `SELECT count(*)::int AS waiting
         FROM pg_stat_activity
         WHERE datname = current_database()
           AND pid <> pg_backend_pid()
           AND wait_event_type = 'Lock'`
      )
      if (rows[0].waiting + returned() === expected) {
        return
      }
      // 上限要低于用例的超时 (默认 5 秒), 否则先到的是超时, 这条带现场的错误出不来
      if (i > 100) {
        throw new Error(
          `等了 2 秒: ${rows[0].waiting} 个排在锁上、${returned()} 个已返回, 应为 ${expected} 个`
        )
      }
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }

  // 闸门占住 gate 指的那一行, 按顺序一个一个发请求, 全部停下之后放行。退役锁从头占到尾
  const raceInOrder = async <T>(
    gate: { text: string; values: number[] },
    folderId: number,
    requests: (() => Promise<T>)[]
  ) => {
    const [holder, retired, observer] = [
      await connect(),
      await connect(),
      await connect()
    ]
    await retired.query('BEGIN')
    await retired.query('SELECT pg_advisory_xact_lock($1::int, $2::int)', [
      RETIRED_FAVORITE_LOCK_NAMESPACE,
      folderId
    ])
    const { rows: held } = await retired.query<{ held: number }>(
      `SELECT count(*)::int AS held FROM pg_locks
       WHERE locktype = 'advisory' AND pid = pg_backend_pid()`
    )
    expect(held).toEqual([{ held: 1 }])
    await holder.query('BEGIN')
    await holder.query(gate.text, gate.values)

    // 每个请求只挂一次计数。接一个空的 catch: 等待期间某个请求先失败了, 不算未处理的拒绝,
    // 失败留到下面的 Promise.all 报出来
    const pending: Promise<T>[] = []
    let returned = 0
    try {
      for (const request of requests) {
        const running = request().finally(() => {
          returned += 1
        })
        running.catch(() => undefined)
        pending.push(running)
        await waitUntilParked(observer, pending.length, () => returned)
      }
    } finally {
      await holder.query('COMMIT')
      await Promise.allSettled(pending)
    }
    const results = await Promise.all(pending)
    await retired.query('COMMIT')
    return results
  }

  it('两路并发收藏: 一行、一条通知', async () => {
    const { owner, patch, folder } = await newScene()

    const results = await raceInOrder(ownerRowGate(owner.id), folder.id, [
      () => setFavorite(folder.id, patch.id, true),
      () => setFavorite(folder.id, patch.id, true)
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

    const results = await raceInOrder(
      await noticeRowGate(folder.id),
      folder.id,
      [
        () => setFavorite(folder.id, patch.id, false),
        () => setFavorite(folder.id, patch.id, false)
      ]
    )

    expect(results).toEqual([
      { added: false, isFavorite: false },
      { added: false, isFavorite: false }
    ])
    await expect(favoritesIn(folder.id)).resolves.toBe(0)
    await expect(noticesFor(folder.id)).resolves.toBe(0)
  })

  // 四种先后各有确定的末态。起点未收藏、收藏先到: 收藏被冻在提交之前, 取消看不见它、什么也
  // 不做, 末态 1 行。起点已收藏、取消先到: 取消被冻住, 收藏在唯一约束上等它提交后重新插入,
  // 末态 1 行。另两种先到者已处于目标状态、直接返回, 末态是后到者的意图。闸门: 起点已收藏时
  // 占住那条通知 (取消收藏停在删它上面), 起点未收藏时占住作者 (收藏停在写通知上)
  it.each([
    { start: '未收藏', favoritedBefore: false, firstIsAdd: true, rowsAfter: 1 },
    {
      start: '未收藏',
      favoritedBefore: false,
      firstIsAdd: false,
      rowsAfter: 1
    },
    { start: '已收藏', favoritedBefore: true, firstIsAdd: true, rowsAfter: 0 },
    { start: '已收藏', favoritedBefore: true, firstIsAdd: false, rowsAfter: 1 }
  ])(
    '起点$start, isAdd:$firstIsAdd 先到、相反的意图后到: 末态 $rowsAfter 行, 通知数跟着关系行走',
    async ({ favoritedBefore, firstIsAdd, rowsAfter }) => {
      const { owner, patch, folder } = await newScene()
      if (favoritedBefore) {
        await setFavorite(folder.id, patch.id, true)
      }
      const gate = favoritedBefore
        ? await noticeRowGate(folder.id)
        : ownerRowGate(owner.id)

      const results = await raceInOrder(gate, folder.id, [
        () => setFavorite(folder.id, patch.id, firstIsAdd),
        () => setFavorite(folder.id, patch.id, !firstIsAdd)
      ])

      expect(
        results.map((result) => (result as { added: boolean }).added)
      ).toEqual([firstIsAdd, !firstIsAdd])
      await expect(favoritesIn(folder.id)).resolves.toBe(rowsAfter)
      await expect(noticesFor(folder.id)).resolves.toBe(rowsAfter)
    }
  )

  // 退役锁曾把同一收藏夹的全部收藏串行。两部 Galgame 的关系行互不相干, 共享的只有收藏夹行上
  // 外键检查取的 KEY SHARE (彼此相容); 通知的 link 带各自的 Galgame, 不会互相去重。两个请求
  // 都冻在写通知的外键检查上, 放行后一起走完
  it('同一收藏夹同时收藏同一作者的两部 Galgame: 两行、两条通知', async () => {
    const { owner, patch, folder } = await newScene()
    const another = await prisma.patch.create({
      data: {
        unique_id: randomUUID().slice(0, 8),
        name: 'favorite contract 2',
        user_id: owner.id
      }
    })

    const results = await raceInOrder(ownerRowGate(owner.id), folder.id, [
      () => setFavorite(folder.id, patch.id, true),
      () => setFavorite(folder.id, another.id, true)
    ])

    expect(results).toEqual([
      { added: true, isFavorite: true },
      { added: true, isFavorite: true }
    ])
    await expect(favoritesIn(folder.id)).resolves.toBe(2)
    await expect(noticesFor(folder.id)).resolves.toBe(2)
  })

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
