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

// 三种点赞在真实 PostgreSQL 上的并发契约 (运行方式见 server/db/__tests__/dbContract.ts)。
// 请求带期望状态 isLike, 事务内的副作用 (通知、萌萌点) 只在点赞行的 count 为 1 时做
// (app/api/patch/_like.ts)。同一 (用户, 目标) 的并发请求由点赞表的复合唯一约束排队:
// INSERT ... ON CONFLICT DO NOTHING 遇到未提交的冲突行会等它结束 (提交了就什么也不插, 是删除
// 且已提交就照插), DELETE 在别人正删着的行上等它提交后重新判断 (行已不在就不计数), 未提交的
// 插入对 DELETE 不可见。所以同一条点赞行上 count 为 1 的事务一个接一个提交,
// 「萌萌点净变化 = 点赞行数, 通知条数 = 点赞行数」不靠通告锁也成立。mock 测不到这一层
// (库怎么排这些语句、Prisma 回的 count), 这里从路由入口驱动、在库里看结果。
//
// 写法: 一条原生连接先对作者的 user 行取 FOR UPDATE (闸门)。点赞写站内信时对收件人做外键
// 检查、取消点赞改作者的萌萌点, 都停在这一行上: 先到的请求被冻在「点赞行已写、还没提交」
// 的位置, 后到的请求撞上它。等到每个请求要么已经返回、要么排在锁上, 再放行。哪个先到由调度
// 决定, 断言只写与先后无关的不变量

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

type Kind = 'rating' | 'comment' | 'resource'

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
    // Galgame、评价 / 评论 / 资源、点赞行与站内信都随 user 级联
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

  const targets = {
    rating: {
      route: () => import('~/app/api/patch/rating/like/route'),
      body: (id: number, isLike: boolean) => ({ ratingId: id, isLike }),
      create: async (authorId: number, patchId: number) =>
        (
          await prisma.patch_rating.create({
            data: {
              recommend: 'yes',
              overall: 8,
              short_summary: '点赞契约的评价',
              user_id: authorId,
              patch_id: patchId
            }
          })
        ).id,
      likes: (id: number) =>
        prisma.patch_rating_like.count({ where: { patch_rating_id: id } })
    },
    comment: {
      route: () => import('~/app/api/patch/comment/like/route'),
      body: (id: number, isLike: boolean) => ({ commentId: id, isLike }),
      create: async (authorId: number, patchId: number) =>
        (
          await prisma.patch_comment.create({
            data: {
              content: '点赞契约的评论',
              user_id: authorId,
              patch_id: patchId
            }
          })
        ).id,
      likes: (id: number) =>
        prisma.user_patch_comment_like_relation.count({
          where: { comment_id: id }
        })
    },
    resource: {
      route: () => import('~/app/api/patch/resource/like/route'),
      body: (id: number, isLike: boolean) => ({ resourceId: id, isLike }),
      create: async (authorId: number, patchId: number) =>
        (
          await prisma.patch_resource.create({
            data: {
              section: 'galgame',
              type: ['pc'],
              language: ['zh-Hans'],
              platform: ['windows'],
              emulator_type: [],
              user_id: authorId,
              patch_id: patchId
            }
          })
        ).id,
      likes: (id: number) =>
        prisma.user_patch_resource_like_relation.count({
          where: { resource_id: id }
        })
    }
  } satisfies Record<Kind, unknown>

  // 作者发了一条评价 / 评论 / 资源, fan 去点赞: 两人不同才会发通知、记萌萌点。
  // 新用户的萌萌点是 0, 每个赞记 1 点, 所以作者的萌萌点就是点赞行的净变化
  const newScene = async (kind: Kind): Promise<Scene> => {
    const [author, fan] = [await newUser(), await newUser()]
    const patch = await prisma.patch.create({
      data: {
        unique_id: randomUUID().slice(0, 8),
        name: 'like contract',
        user_id: author.id
      }
    })
    const targetId = await targets[kind].create(author.id, patch.id)
    verifyHeaderCookieMock.mockResolvedValue({ uid: fan.id })
    return { authorId: author.id, fanId: fan.id, targetId }
  }

  const setLike = async (kind: Kind, scene: Scene, isLike: boolean) => {
    const { PUT } = await targets[kind].route()
    const request = new Request('http://localhost/api/patch/like', {
      method: 'PUT',
      body: JSON.stringify(targets[kind].body(scene.targetId, isLike))
    }) as unknown as Parameters<typeof PUT>[0]
    const response = await PUT(request)
    return response.json() as Promise<unknown>
  }

  const stateOf = async (kind: Kind, scene: Scene) => {
    const author = await prisma.user.findUniqueOrThrow({
      where: { id: scene.authorId },
      select: { moemoepoint: true }
    })
    return {
      likes: await targets[kind].likes(scene.targetId),
      notices: await prisma.user_message.count({
        where: {
          type: 'like',
          sender_id: scene.fanId,
          recipient_id: scene.authorId
        }
      }),
      points: author.moemoepoint
    }
  }

  // 等到每个请求要么已经返回、要么排在锁上。观察用的连接不开事务: pg_stat_activity 在同一个
  // 事务里读到的是第一次读取时的快照。数的是本库里所有在等锁的会话: 各文件逐个跑
  // (--no-file-parallelism), 此刻库里只有这个用例的会话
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
      if (i > 150) {
        throw new Error(
          `等了 3 秒: ${rows[0].waiting} 个排在锁上、${returned()} 个已返回, 共 ${expected} 个`
        )
      }
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }

  // 闸门: 占住作者的 user 行, 等 fire 发出的请求全都返回或排在锁上, 再放行
  const raceBehindAuthor = async <T>(
    authorId: number,
    fire: () => Promise<T>[]
  ) => {
    const [holder, observer] = [await connect(), await connect()]
    await holder.query('BEGIN')
    await holder.query('SELECT 1 FROM "user" WHERE id = $1 FOR UPDATE', [
      authorId
    ])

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
      await waitUntilParked(observer, pending.length, () => returned)
    } finally {
      await holder.query('COMMIT')
      await settled
    }
    return Promise.all(pending)
  }

  describe.each<Kind>(['rating', 'comment', 'resource'])('%s', (kind) => {
    it('两路并发的 isLike:true: 一行点赞、作者萌萌点只 +1、一条通知', async () => {
      const scene = await newScene(kind)

      const results = await raceBehindAuthor(scene.authorId, () => [
        setLike(kind, scene, true),
        setLike(kind, scene, true)
      ])

      expect(results).toEqual([true, true])
      await expect(stateOf(kind, scene)).resolves.toEqual({
        likes: 1,
        notices: 1,
        points: 1
      })
    })

    it('两路并发的 isLike:false (起点已赞): 点赞行没了、萌萌点只 -1 一次、通知删掉', async () => {
      const scene = await newScene(kind)
      await expect(setLike(kind, scene, true)).resolves.toBe(true)
      await expect(stateOf(kind, scene)).resolves.toEqual({
        likes: 1,
        notices: 1,
        points: 1
      })

      const results = await raceBehindAuthor(scene.authorId, () => [
        setLike(kind, scene, false),
        setLike(kind, scene, false)
      ])

      expect(results).toEqual([false, false])
      await expect(stateOf(kind, scene)).resolves.toEqual({
        likes: 0,
        notices: 0,
        points: 0
      })
    })

    // 两种先后都合法: 先赞后取消是 0 行, 先取消后赞是 1 行。不论哪种, 萌萌点与通知都跟着
    // 点赞行走。起点未赞时, 先到的赞被冻在提交之前, 取消看不见它、什么也不做; 起点已赞时,
    // 先到的取消被冻住, 赞在唯一约束上等它提交后重新插入
    it.each([
      ['未赞', false],
      ['已赞', true]
    ])(
      '并发的 isLike:true 与 isLike:false (起点%s): 末态是某一种串行顺序的结果, 萌萌点与通知数都等于点赞行数',
      async (_label, likedBefore) => {
        const scene = await newScene(kind)
        if (likedBefore) {
          await expect(setLike(kind, scene, true)).resolves.toBe(true)
        }

        const results = await raceBehindAuthor(scene.authorId, () => [
          setLike(kind, scene, true),
          setLike(kind, scene, false)
        ])

        expect(results).toEqual([true, false])
        const state = await stateOf(kind, scene)
        expect([0, 1]).toContain(state.likes)
        expect(state).toEqual({
          likes: state.likes,
          notices: state.likes,
          points: state.likes
        })
      }
    )
  })
})
