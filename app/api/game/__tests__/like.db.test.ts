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
import { LIKE_OFFSET_WINDOW_MS } from '~/constants/points'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract
} from '~/server/db/__tests__/dbContract'
import { kunCount } from '~/server/db/rows'

// 三种点赞在真实 PostgreSQL 上的并发契约 (运行方式见 server/db/__tests__/dbContract.ts)。
// 请求带期望状态 isLike, 事务内的副作用 (通知、萌萌点) 只在点赞行的 count 为 1 时做
// (app/api/game/_like.ts)。同一 (用户, 目标) 的并发请求由点赞表的复合唯一约束排队:
// INSERT ... ON CONFLICT DO NOTHING 遇到未提交的冲突行会等它结束 (提交了就什么也不插, 是删除
// 且已提交就照插), DELETE 在别人正删着的行上等它提交后重新判断 (行已不在就不计数), 未提交的
// 插入对 DELETE 不可见。所以同一条点赞行上 count 为 1 的事务一个接一个提交,
// 「萌萌点净变化 = 点赞行数, 通知条数 = 点赞行数」不靠通告锁也成立。萌萌点每变一次, 同一个
// 事务里就记一行流水 (server/points/account.ts), 所以作者的流水也跟着点赞行走: 每个生效的赞
// 一行 +1, 生效的取消把 24 小时内最近的那行 +1 删掉、抵消不了才记一行 -1, 空操作不记。mock 测不到这一层
// (库怎么排这些语句、Prisma 回的 count), 这里从路由入口驱动、在库里看结果。
//
// 写法: 一条原生连接先对作者的 user 行取 FOR UPDATE (闸门)。点赞写站内信时对收件人做外键
// 检查、取消点赞改作者的萌萌点, 都停在这一行上: 先到的请求被冻在「点赞行已写、还没提交」
// 的位置。请求一个一个发: 前一个停在锁上 (或已经返回) 之后才发下一个, 先后是确定的, 后到的
// 撞上还没提交的先到者。全部停下之后放行。每种先后的末态都由上面的库语义定死, 逐例写出;
// 不论哪种, 萌萌点与通知数都跟着点赞行走。
// 退役的 481004 通告锁 (点赞者 uid 为键) 由第三条连接全程占着: 点赞要是还取它, 放行之后
// 仍停在它上面, 用例超时变红。它的键比 (用户, 目标) 粗, 去掉之后同一用户对不同目标的
// 点赞也并行了, 末尾一例看这一种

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

// 提交后的失效 (会话、未读、评论分页、资源族缓存) 落在 Redis 上, 与这里要看的事无关
const redis = await vi.hoisted(async () =>
  (await import('~/server/auth/__tests__/_redisFake')).createRedisFake()
)
vi.mock('~/lib/redis', () => redis.module)

// 退役的点赞锁域 (server/db/locks.ts 的 RETIRED_ADVISORY_DOMAIN.likeToggle)。写字面量:
// 从登记表读的话, 有人把它挪回在用的域, 这里取到 undefined, 传进库里是 NULL;
// pg_advisory_xact_lock 是 STRICT 函数, 什么也不锁, 用例照样全绿
const RETIRED_LIKE_LOCK_NAMESPACE = 481004

type Kind = 'rating' | 'comment' | 'resource'

// 作者流水里的两种行 (按 id 升序)
const RECEIVED = { reason: 'like_received', delta: 1 }
const REVOKED = { reason: 'like_revoked', delta: -1 }

interface Scene {
  authorId: number
  fanId: number
  targetId: number
}

describe.skipIf(!dbContractUrl)('likes on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let createdUserIds: number[] = []
  const clients: pg.Client[] = []

  beforeAll(async () => {
    prisma = await openDbContract()
  })

  afterEach(async () => {
    // 先收连接: 失败的用例可能还握着锁, 不收的话下面的删除会一直等
    await Promise.all(clients.splice(0).map((client) => client.end()))
    // Galgame、评价 / 评论 / 资源、点赞行、站内信与萌萌点流水都随 user 级联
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

  const newUser = async () => {
    const user = await prisma.orm.public.user.select('id').create({
      name: randomUUID().slice(0, 17),
      email: `${randomUUID()}@example.com`,
      password: 'hash'
    })
    createdUserIds.push(user.id)
    return user
  }

  const targets = {
    rating: {
      route: () => import('~/app/api/game/rating/like/route'),
      body: (id: number, isLike: boolean) => ({ ratingId: id, isLike }),
      create: async (authorId: number, gameId: number) =>
        (
          await prisma.orm.public.game_rating.create({
            recommend: 'yes',
            overall: 8,
            short_summary: '点赞契约的评价',
            user_id: authorId,
            game_id: gameId
          })
        ).id,
      likes: (id: number) =>
        kunCount(
          prisma.orm.public.game_rating_like.where({ game_rating_id: id })
        )
    },
    comment: {
      route: () => import('~/app/api/game/comment/like/route'),
      body: (id: number, isLike: boolean) => ({ commentId: id, isLike }),
      create: async (authorId: number, gameId: number) =>
        (
          await prisma.orm.public.game_comment.create({
            content: '点赞契约的评论',
            user_id: authorId,
            game_id: gameId
          })
        ).id,
      likes: (id: number) =>
        kunCount(
          prisma.orm.public.user_game_comment_like_relation.where({
            comment_id: id
          })
        )
    },
    resource: {
      route: () => import('~/app/api/game/resource/like/route'),
      body: (id: number, isLike: boolean) => ({ resourceId: id, isLike }),
      create: async (authorId: number, gameId: number) =>
        (
          await prisma.orm.public.game_resource.create({
            section: 'galgame',
            type: ['pc'],
            language: ['zh-Hans'],
            platform: ['windows'],
            emulator_type: [],
            user_id: authorId,
            game_id: gameId
          })
        ).id,
      likes: (id: number) =>
        kunCount(
          prisma.orm.public.user_game_resource_like_relation.where({
            resource_id: id
          })
        )
    }
  } satisfies Record<Kind, unknown>

  // 作者发了一条评价 / 评论 / 资源, fan 去点赞: 两人不同才会发通知、记萌萌点。
  // 新用户的萌萌点是 0、没有流水, 每个赞记 1 点, 所以作者的萌萌点就是点赞行的净变化,
  // 也是作者流水的合计
  const newScene = async (kind: Kind): Promise<Scene> => {
    const [author, fan] = [await newUser(), await newUser()]
    const game = await prisma.orm.public.game.create({
      unique_id: randomUUID().slice(0, 8),
      name: 'like contract',
      user_id: author.id
    })
    const targetId = await targets[kind].create(author.id, game.id)
    verifyHeaderCookieMock.mockResolvedValue({ uid: fan.id })
    return { authorId: author.id, fanId: fan.id, targetId }
  }

  // 同一作者在另一部 Galgame 下的同类目标 (一部 Galgame 每人只能写一条评价)
  const anotherTarget = async (kind: Kind, scene: Scene): Promise<Scene> => {
    const game = await prisma.orm.public.game.create({
      unique_id: randomUUID().slice(0, 8),
      name: 'like contract 2',
      user_id: scene.authorId
    })
    return {
      ...scene,
      targetId: await targets[kind].create(scene.authorId, game.id)
    }
  }

  const setLike = async (kind: Kind, scene: Scene, isLike: boolean) => {
    const { PUT } = await targets[kind].route()
    const request = new Request('http://localhost/api/game/like', {
      method: 'PUT',
      body: JSON.stringify(targets[kind].body(scene.targetId, isLike))
    }) as unknown as Parameters<typeof PUT>[0]
    const response = await PUT(request)
    return response.json() as Promise<unknown>
  }

  const stateOf = async (kind: Kind, scene: Scene) => {
    const author = await prisma.orm.public.user
      .where({ id: scene.authorId })
      .select('moemoepoint')
      .firstOrThrow()
    return {
      likes: await targets[kind].likes(scene.targetId),
      notices: await kunCount(
        prisma.orm.public.user_message.where({
          type: 'like',
          sender_id: scene.fanId,
          recipient_id: scene.authorId
        })
      ),
      points: author.moemoepoint,
      ledger: await prisma.orm.public.point_ledger
        .where({ user_id: scene.authorId })
        .select('reason', 'delta')
        .orderBy((entry) => entry.id.asc())
        .all()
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

  // 闸门占住作者的 user 行, 按顺序一个一个发请求, 全部停下之后放行。退役锁从头占到尾
  const raceInOrder = async <T>(
    scene: Scene,
    requests: (() => Promise<T>)[]
  ) => {
    const [holder, retired, observer] = [
      await connect(),
      await connect(),
      await connect()
    ]
    await retired.query('BEGIN')
    await retired.query('SELECT pg_advisory_xact_lock($1::int, $2::int)', [
      RETIRED_LIKE_LOCK_NAMESPACE,
      scene.fanId
    ])
    const { rows: held } = await retired.query<{ held: number }>(
      `SELECT count(*)::int AS held FROM pg_locks
       WHERE locktype = 'advisory' AND pid = pg_backend_pid()`
    )
    expect(held).toEqual([{ held: 1 }])
    await holder.query('BEGIN')
    await holder.query('SELECT 1 FROM "user" WHERE id = $1 FOR UPDATE', [
      scene.authorId
    ])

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

  describe.each<Kind>(['rating', 'comment', 'resource'])('%s', (kind) => {
    it('两路并发的 isLike:true: 一行点赞、作者萌萌点只 +1、一条通知', async () => {
      const scene = await newScene(kind)

      const results = await raceInOrder(scene, [
        () => setLike(kind, scene, true),
        () => setLike(kind, scene, true)
      ])

      expect(results).toEqual([true, true])
      await expect(stateOf(kind, scene)).resolves.toEqual({
        likes: 1,
        notices: 1,
        points: 1,
        ledger: [RECEIVED]
      })
    })

    it('两路并发的 isLike:false (起点已赞): 点赞行没了、萌萌点只 -1 一次、通知删掉', async () => {
      const scene = await newScene(kind)
      await expect(setLike(kind, scene, true)).resolves.toBe(true)
      await expect(stateOf(kind, scene)).resolves.toEqual({
        likes: 1,
        notices: 1,
        points: 1,
        ledger: [RECEIVED]
      })

      const results = await raceInOrder(scene, [
        () => setLike(kind, scene, false),
        () => setLike(kind, scene, false)
      ])

      expect(results).toEqual([false, false])
      await expect(stateOf(kind, scene)).resolves.toEqual({
        likes: 0,
        notices: 0,
        points: 0,
        ledger: []
      })
    })

    // 每次切换都是真实的状态变化 (count 为 1), 期望状态挡不住; 不抵消的话每个来回留下两行
    it('反复点赞、取消 20 个来回: 作者的流水不增长', async () => {
      const scene = await newScene(kind)

      for (let i = 0; i < 20; i++) {
        await expect(setLike(kind, scene, true)).resolves.toBe(true)
        await expect(setLike(kind, scene, false)).resolves.toBe(false)
      }
      await expect(stateOf(kind, scene)).resolves.toEqual({
        likes: 0,
        notices: 0,
        points: 0,
        ledger: []
      })

      await expect(setLike(kind, scene, true)).resolves.toBe(true)
      await expect(stateOf(kind, scene)).resolves.toEqual({
        likes: 1,
        notices: 1,
        points: 1,
        ledger: [RECEIVED]
      })
    })

    it('取消很久以前的赞: 早先的那行留着, 另记一行 -1', async () => {
      const scene = await newScene(kind)
      await expect(setLike(kind, scene, true)).resolves.toBe(true)
      await prisma.orm.public.point_ledger
        .where({ user_id: scene.authorId })
        .updateAndCount({
          created: new Date(Date.now() - LIKE_OFFSET_WINDOW_MS - 1000)
        })

      await expect(setLike(kind, scene, false)).resolves.toBe(false)
      await expect(stateOf(kind, scene)).resolves.toEqual({
        likes: 0,
        notices: 0,
        points: 0,
        ledger: [RECEIVED, REVOKED]
      })
    })

    // 四种先后各有确定的末态。起点未赞、赞先到: 赞被冻在提交之前, 取消看不见它、什么也不做,
    // 末态 1 行。起点已赞、取消先到: 取消被冻住, 赞在唯一约束上等它提交后重新插入, 末态 1 行
    // (赞若没等、把已提交的旧行当成已赞, 末态会是 0)。另两种先到者已处于目标状态、直接返回
    // (有门时不碰作者的 user 行), 末态是后到者的意图。取消抵消掉起点那次赞的流水, 所以
    // 流水的行数也等于点赞行数
    it.each([
      {
        start: '未赞',
        likedBefore: false,
        firstIsLike: true,
        likesAfter: 1,
        ledger: [RECEIVED]
      },
      {
        start: '未赞',
        likedBefore: false,
        firstIsLike: false,
        likesAfter: 1,
        ledger: [RECEIVED]
      },
      {
        start: '已赞',
        likedBefore: true,
        firstIsLike: true,
        likesAfter: 0,
        ledger: []
      },
      {
        start: '已赞',
        likedBefore: true,
        firstIsLike: false,
        likesAfter: 1,
        ledger: [RECEIVED]
      }
    ])(
      '起点$start, isLike:$firstIsLike 先到、相反的意图后到: 末态 $likesAfter 行, 萌萌点与通知数跟着点赞行走',
      async ({ likedBefore, firstIsLike, likesAfter, ledger }) => {
        const scene = await newScene(kind)
        if (likedBefore) {
          await expect(setLike(kind, scene, true)).resolves.toBe(true)
        }

        const results = await raceInOrder(scene, [
          () => setLike(kind, scene, firstIsLike),
          () => setLike(kind, scene, !firstIsLike)
        ])

        expect(results).toEqual([firstIsLike, !firstIsLike])
        await expect(stateOf(kind, scene)).resolves.toEqual({
          likes: likesAfter,
          notices: likesAfter,
          points: likesAfter,
          ledger
        })
      }
    )

    // 退役锁曾把同一用户的全部点赞串行。两个目标不同, 点赞行互不相干; 共享的只有作者的
    // user 行 (萌萌点是单条自增的 UPDATE, 排在事务最后) 与通知表 (link 带目标 id, 不会互相
    // 去重)。两个请求都冻在写通知的外键检查上, 放行后一起走完
    it('同一用户同时赞同一作者的两个目标: 两行点赞、萌萌点 +2、两条通知', async () => {
      const scene = await newScene(kind)
      const second = await anotherTarget(kind, scene)

      const results = await raceInOrder(scene, [
        () => setLike(kind, scene, true),
        () => setLike(kind, second, true)
      ])

      expect(results).toEqual([true, true])
      await expect(targets[kind].likes(second.targetId)).resolves.toBe(1)
      await expect(stateOf(kind, scene)).resolves.toEqual({
        likes: 1,
        notices: 2,
        points: 2,
        ledger: [RECEIVED, RECEIVED]
      })
    })
  })
})
