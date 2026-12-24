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
import { kunCount } from '~/server/db/rows'

// 取锁顺序在真实 PostgreSQL 上的两事务复现 (运行方式见 dbContract.ts)。每个用例对应
// server/db/locks.ts 的 LOCK_PROTOCOL 里一条已关闭的逆序。两组例外: 「删收藏夹与删游戏」守的是
// 仍开着的 R6 (两边真的互等, 看的是被回滚的一方重放之后都做完); 末尾一组不是逆序, 是删游戏在
// game 行锁下才收集待清理内容 (同一种写法: 对手拿着锁, 被测入口停在它上面)。
//
// 写法: 「对手」是一条原生连接, 按对面那条路径的先后取两把锁; 被测的真实入口夹在两步之间
// 起跑。入口得停在对手的第一把锁上, 而且此时手里没有对手第二步要的东西 —— 否则两边互等,
// 由数据库判死锁回滚其一。发现死锁的是等待超过 deadlock_timeout 的那个会话, 它回滚自己:
// 对手的这个值调到 100 毫秒 (入口用默认的 1 秒), 所以总是对手先发现、对手的语句抛 40P01,
// 用例变红。不能指望入口来报: 带 retry 的入口被回滚之后重放一遍就过了, 用例照样绿。
// 把入口的取锁顺序改回去, 对应的用例就会这样红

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

// 库外的副作用 (Redis、搜索引擎) 换成假实现, 出箱入队照常写库
const redis = await vi.hoisted(async () =>
  (await import('~/server/auth/__tests__/_redisFake')).createRedisFake()
)
vi.mock('~/lib/redis', () => redis.module)
vi.mock('~/lib/meilisearch', () => ({ getMeiliClient: () => null }))
// 删除出箱照常入队; 提交后的即时消费不跑: 它会去删对象存储, 还会把要断言的出箱行消费掉
vi.mock('~/server/storage/s3Outbox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/server/storage/s3Outbox')>()),
  kickS3DeletionDrain: vi.fn()
}))

// 审核开关: 打开且不是试运行时, 带文本的新内容被拦截 (资源写成待审核)
const moderation = vi.hoisted(() => ({ enabled: false }))
vi.mock('~/server/moderation/config', () => ({
  getModerationConfig: async () => ({
    enabled: moderation.enabled,
    dryRun: false
  })
}))

interface Session {
  pid: number
  wait_event_type: string | null
  query: string
}

interface Statement {
  text: string
  values: unknown[]
}

describe.skipIf(!dbContractUrl)('lock order on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let createdUserIds: number[] = []
  const clients: pg.Client[] = []

  beforeAll(async () => {
    prisma = await openDbContract()
  })

  afterEach(async () => {
    // 先收连接: 失败的用例可能还握着锁, 不收的话下面的删除会一直等
    await Promise.all(clients.splice(0).map((client) => client.end()))
    // Galgame、资源、评论、萌萌点流水都随 user 级联
    await prisma.orm.public.user
      .where((user) => user.id.in(createdUserIds))
      .deleteAndCount()
    createdUserIds = []
    redis.reset()
    verifyHeaderCookieMock.mockReset()
    moderation.enabled = false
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

  const backendPid = async (client: pg.Client) => {
    const { rows } = await client.query<{ pid: number }>(
      'SELECT pg_backend_pid() AS pid'
    )
    return rows[0].pid
  }

  // 等到有会话排在 blocker 这个后端拿着的锁上, 返回它们。只认被 blocker 挡住的
  // (pg_blocking_pids), 库里别的等待者不算。观察用的连接不开事务: pg_stat_activity 在同一个
  // 事务里读到的是第一次读取时的快照
  const waitForBlockedBy = async (observer: pg.Client, blocker: number) => {
    for (let i = 0; ; i++) {
      const { rows } = await observer.query<Session>(
        `SELECT pid, wait_event_type, query
         FROM pg_stat_activity
         WHERE datname = current_database()
           AND $1::int = ANY(pg_blocking_pids(pid))`,
        [blocker]
      )
      if (rows.length > 0) {
        return rows
      }
      // 上限要低于用例的超时 (默认 5 秒), 否则先到的是超时, 这条带现场的错误出不来
      if (i > 150) {
        throw new Error(`等了 3 秒没有会话排在后端 ${blocker} 的锁上`)
      }
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }

  // 对手先取 first (可以是依次执行的几条), 被测入口起跑并停在它上面, 对手再取 second 并提交。
  // detector: 互等时由谁先发现。缺省是对手 (见文件头); 'entry' 留给要看「入口被回滚之后
  // 重放」的用例: 对手也用默认的 1 秒, 先开始等的入口先发现
  const raceAgainst = async <T>(
    rivalLocks: { first: Statement | Statement[]; second: Statement },
    run: () => Promise<T>,
    { detector = 'rival' }: { detector?: 'rival' | 'entry' } = {}
  ) => {
    const [rival, observer] = [await connect(), await connect()]
    const rivalPid = await backendPid(rival)
    await rival.query('BEGIN')
    if (detector === 'rival') {
      // 入口比对手早开始等, 但它的 deadlock_timeout 是 1 秒
      await rival.query(`SET LOCAL deadlock_timeout = '100ms'`)
    }
    for (const statement of [rivalLocks.first].flat()) {
      await rival.query(statement.text, statement.values)
    }

    const pending = run()
    const settled = Promise.allSettled([pending])
    try {
      await waitForBlockedBy(observer, rivalPid)
      await rival.query(rivalLocks.second.text, rivalLocks.second.values)
      await rival.query('COMMIT')
    } catch (error) {
      await rival.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      await settled
    }
    return pending
  }

  const newUser = async (role = 1) => {
    const user = await prisma.orm.public.user.select('id', 'name').create({
      name: randomUUID().slice(0, 17),
      email: `${randomUUID()}@example.com`,
      password: 'hash',
      role
    })
    createdUserIds.push(user.id)
    return user
  }

  // 后台服务收会话里的操作者, 审计行的 user_id 带外键: 操作者必须是库里真有的账号
  const newAdmin = async () => {
    const { kunTestActor } =
      await import('~/app/api/utils/__tests__/kunTestActor')
    const user = await newUser(4)
    return kunTestActor({ uid: user.id, role: 4, name: user.name })
  }

  const newGame = (userId: number) =>
    prisma.orm.public.game.create({
      unique_id: randomUUID().slice(0, 8),
      name: 'lock order',
      user_id: userId
    })

  const newResource = (userId: number, gameId: number) =>
    prisma.orm.public.game_resource.include('links').create({
      section: 'galgame',
      type: ['pc'],
      language: ['zh-Hans'],
      platform: ['windows'],
      emulator_type: [],
      user_id: userId,
      game_id: gameId,
      links: (link) =>
        link.create([
          {
            storage: 'user',
            size: '1 GB',
            content: 'https://example.com/file',
            sort_order: 0
          }
        ])
    })

  describe('R1 下载计数', () => {
    // 对手是任何「资源行 → game 行」的路径 (资源编辑、删除、迁移、删游戏)
    it('先碰资源行、最后才碰 game 行: 对手锁着资源行去拿 game 行时不互等', async () => {
      const { PUT } = await import('~/app/api/game/resource/download/route')
      const owner = await newUser()
      const game = await newGame(owner.id)
      const resource = await newResource(owner.id, game.id)
      const [link] = resource.links
      verifyHeaderCookieMock.mockResolvedValue({ uid: owner.id })

      const response = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM game_resource WHERE id = $1 FOR UPDATE',
            values: [resource.id]
          },
          second: {
            text: 'SELECT id FROM game WHERE id = $1 FOR NO KEY UPDATE',
            values: [game.id]
          }
        },
        () =>
          PUT(
            new Request('http://localhost/api/game/resource/download', {
              method: 'PUT',
              body: JSON.stringify({
                gameId: game.id,
                resourceId: resource.id,
                linkId: link.id
              })
            }) as unknown as Parameters<typeof PUT>[0]
          )
      )

      expect(await response.json()).toEqual({})
      expect(
        await prisma.orm.public.game_resource
          .where({ id: resource.id })
          .select('download')
          .include('game', (game) => game.select('download'))
          .include('links', (link) => link.select('download'))
          .first()
      ).toEqual({
        download: 1,
        game: { download: 1 },
        links: [{ download: 1 }]
      })
    })
  })

  describe('R2 发布被拦截的资源', () => {
    // 对手是收回发布奖励的资源删除: game 行 → 作者的 user 行。被拦截的资源不触发计数,
    // INSERT 之后第一次碰 game 行是写 resource_update_time
    it('发奖励排在 game 行之后: 对手锁着 game 行去扣作者的萌萌点时不互等', async () => {
      const { createGameResource } =
        await import('~/app/api/game/resource/create')
      const { kunTestActor } =
        await import('~/app/api/utils/__tests__/kunTestActor')
      const author = await newUser()
      const game = await newGame(author.id)
      // 已有一条资源: 新发布的不走首个资源的人工初审, 而是送审并被拦截
      await newResource(author.id, game.id)
      moderation.enabled = true
      const before = await prisma.orm.public.user
        .where({ id: author.id })
        .select('moemoepoint')
        .firstOrThrow()

      const created = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM game WHERE id = $1 FOR NO KEY UPDATE',
            values: [game.id]
          },
          second: {
            text: 'UPDATE "user" SET moemoepoint = moemoepoint - 3 WHERE id = $1',
            values: [author.id]
          }
        },
        () =>
          createGameResource(
            {
              gameId: game.id,
              section: 'patch',
              name: '被拦截的资源',
              note: '',
              type: ['patch'],
              language: ['zh-Hans'],
              platform: ['windows'],
              emulatorType: [],
              modelName: '',
              links: [
                {
                  storage: 'user',
                  content: 'https://example.com/file',
                  size: '1 GB',
                  code: '',
                  password: ''
                }
              ]
            },
            kunTestActor({ uid: author.id, role: 1 })
          )
      )

      expect(created).toMatchObject({ status: 3 })
      // 对手扣了 3 点, 发布奖励又加回来
      expect(
        await prisma.orm.public.user
          .where({ id: author.id })
          .select('moemoepoint')
          .firstOrThrow()
      ).toEqual(before)
      // 发布奖励的流水与它在同一个事务里提交 (对手是手写的 UPDATE, 不经写者、不记流水)
      expect(
        await prisma.orm.public.point_ledger
          .where({ user_id: author.id })
          .select('reason', 'delta')
          .all()
      ).toEqual([{ reason: 'resource_publish', delta: 3 }])
    })
  })

  // R9 之后资源删除一开始就锁住资源下的评论行, 在那条锁语句上就排到对手后面。这一组现在守的
  // 是「不互等」与清理结果, 不再区分任务与申诉清在删除之前还是之后: 那个先后由
  // server/content/resource/__tests__/remove.test.ts 的语句序列钉着
  describe('R3 资源删除与资源评论的审核任务', () => {
    // 对手是对资源评论的审核裁决: 评论行 → 任务行
    it('评论的待审任务在评论行随资源级联删掉之后才清: 对手锁着评论行去认领任务时不互等', async () => {
      const { deleteResource } = await import('~/app/api/game/resource/delete')
      const { kunTestActor } =
        await import('~/app/api/utils/__tests__/kunTestActor')
      const author = await newUser()
      const game = await newGame(author.id)
      const resource = await newResource(author.id, game.id)
      const comment = await prisma.orm.public.game_comment.create({
        content: '资源评论',
        status: 1,
        user_id: author.id,
        game_id: game.id,
        resource_id: resource.id
      })
      const task = await prisma.orm.public.moderation_task.create({
        content_type: 'comment',
        content_id: comment.id,
        payload: {},
        user_id: author.id
      })

      const result = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM game_comment WHERE id = $1 FOR UPDATE',
            values: [comment.id]
          },
          second: {
            text: `UPDATE moderation_task SET status = 'approved' WHERE id = $1 AND status = 'pending'`,
            values: [task.id]
          }
        },
        () =>
          deleteResource(
            { resourceId: resource.id },
            kunTestActor({ uid: author.id, role: 1 })
          )
      )

      expect(result).toEqual({})
      expect(
        await kunCount(prisma.orm.public.game_comment.where({ id: comment.id }))
      ).toBe(0)
      // 对手先认领了任务: 它已有结论, 留作历史
      expect(
        await prisma.orm.public.moderation_task
          .where({ id: task.id })
          .select('status')
          .first()
      ).toEqual({ status: 'approved' })
    })

    // 对手是对资源评论的申诉处理: 评论行 → 申诉行
    it('评论的待处理申诉同样在删除之后才清: 对手锁着评论行去认领申诉时不互等', async () => {
      const { deleteResource } = await import('~/app/api/game/resource/delete')
      const { kunTestActor } =
        await import('~/app/api/utils/__tests__/kunTestActor')
      const author = await newUser()
      const game = await newGame(author.id)
      const resource = await newResource(author.id, game.id)
      const comment = await prisma.orm.public.game_comment.create({
        content: '资源评论',
        status: 2,
        user_id: author.id,
        game_id: game.id,
        resource_id: resource.id
      })
      const rejected = await prisma.orm.public.moderation_task.create({
        content_type: 'comment',
        content_id: comment.id,
        payload: {},
        status: 'rejected',
        user_id: author.id
      })
      const appeal = await prisma.orm.public.moderation_appeal.create({
        content_type: 'comment',
        content_id: comment.id,
        payload: { text: '改过的评论' },
        task_id: rejected.id,
        user_id: author.id
      })

      const result = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM game_comment WHERE id = $1 FOR UPDATE',
            values: [comment.id]
          },
          second: {
            text: `UPDATE moderation_appeal SET status = 'rejected' WHERE id = $1 AND status = 'pending'`,
            values: [appeal.id]
          }
        },
        () =>
          deleteResource(
            { resourceId: resource.id },
            kunTestActor({ uid: author.id, role: 1 })
          )
      )

      expect(result).toEqual({})
      // 对手先认领了申诉: 它已有结论, 留作历史
      expect(
        await prisma.orm.public.moderation_appeal
          .where({ id: appeal.id })
          .select('status')
          .first()
      ).toEqual({ status: 'rejected' })
    })

    // 上两条里任务与申诉被对手改成了有结论的。没有对手时, 待审的任务与待处理的申诉仍要被清掉
    it('没有并发时资源评论的待审任务与待处理申诉随资源删除清掉', async () => {
      const { deleteResource } = await import('~/app/api/game/resource/delete')
      const { kunTestActor } =
        await import('~/app/api/utils/__tests__/kunTestActor')
      const author = await newUser()
      const game = await newGame(author.id)
      const resource = await newResource(author.id, game.id)
      const comment = await prisma.orm.public.game_comment.create({
        content: '资源评论',
        status: 2,
        user_id: author.id,
        game_id: game.id,
        resource_id: resource.id
      })
      const task = await prisma.orm.public.moderation_task.create({
        content_type: 'comment',
        content_id: comment.id,
        payload: {},
        user_id: author.id
      })
      // 申诉挂在一条已被拒绝的任务上
      const rejected = await prisma.orm.public.moderation_task.create({
        content_type: 'comment',
        content_id: comment.id,
        payload: {},
        status: 'rejected',
        user_id: author.id
      })
      const appeal = await prisma.orm.public.moderation_appeal.create({
        content_type: 'comment',
        content_id: comment.id,
        payload: { text: '改过的评论' },
        task_id: rejected.id,
        user_id: author.id
      })

      await expect(
        deleteResource(
          { resourceId: resource.id },
          kunTestActor({ uid: author.id, role: 1 })
        )
      ).resolves.toEqual({})

      expect(
        await kunCount(prisma.orm.public.moderation_task.where({ id: task.id }))
      ).toBe(0)
      expect(
        await kunCount(
          prisma.orm.public.moderation_appeal.where({ id: appeal.id })
        )
      ).toBe(0)
    })
  })

  describe('R4 删游戏与评论的变更', () => {
    // 对手是删游戏: game 行 → 级联的评论行。评论一侧先对 game 行取 KEY SHARE 排在它后面,
    // 不能先锁评论行、再经计数触发器去改 game 行
    it('屏蔽公开评论先钉住 game 行: 对手拿着 game 行去级联删评论时不互等', async () => {
      const { updateCommentShadowBan } =
        await import('~/app/api/admin/comment/shadow-ban/shadowBan')
      const admin = await newAdmin()
      const author = await newUser()
      const game = await newGame(author.id)
      const comment = await prisma.orm.public.game_comment.create({
        content: '公开的游戏级评论',
        user_id: author.id,
        game_id: game.id
      })

      const result = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM game WHERE id = $1 FOR UPDATE',
            values: [game.id]
          },
          second: {
            text: 'DELETE FROM game WHERE id = $1',
            values: [game.id]
          }
        },
        () =>
          updateCommentShadowBan({ commentId: comment.id, status: 2 }, admin)
      )

      // 游戏先删完, 屏蔽在锁下发现评论已经不在
      expect(result).toBe('未找到该评论')
      expect(
        await kunCount(prisma.orm.public.game.where({ id: game.id }))
      ).toBe(0)
    })

    it('作者删除自己的公开评论先钉住 game 行', async () => {
      const { deleteComment } = await import('~/app/api/game/comment/delete')
      const { kunTestActor } =
        await import('~/app/api/utils/__tests__/kunTestActor')
      const author = await newUser()
      const game = await newGame(author.id)
      const comment = await prisma.orm.public.game_comment.create({
        content: '公开的游戏级评论',
        user_id: author.id,
        game_id: game.id
      })

      const result = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM game WHERE id = $1 FOR UPDATE',
            values: [game.id]
          },
          second: {
            text: 'DELETE FROM game WHERE id = $1',
            values: [game.id]
          }
        },
        () =>
          deleteComment(
            { commentId: comment.id },
            kunTestActor({ uid: author.id, role: 1 })
          )
      )

      expect(typeof result).toBe('string')
      expect(
        await kunCount(prisma.orm.public.game.where({ id: game.id }))
      ).toBe(0)
    })

    // 审核裁决与申诉处理自己先锁评论行、再调命令: 命令里的钉锁排在评论行之后就晚了,
    // 这两个入口要自己先钉
    it('审核通过待审的评论先钉住 game 行', async () => {
      const { applyModerationVerdict } =
        await import('~/server/moderation/apply')
      const author = await newUser()
      const game = await newGame(author.id)
      const comment = await prisma.orm.public.game_comment.create({
        content: '待审的游戏级评论',
        status: 1,
        user_id: author.id,
        game_id: game.id
      })
      const task = await prisma.orm.public.moderation_task.create({
        content_type: 'comment',
        content_id: comment.id,
        payload: {
          v: 2,
          segments: [{ label: '评论', kind: 'markdown', value: '待审' }]
        },
        user_id: author.id
      })

      // 不抛死锁即可: 游戏先删完, 裁决在锁下发现评论已经不在
      await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM game WHERE id = $1 FOR UPDATE',
            values: [game.id]
          },
          second: {
            text: 'DELETE FROM game WHERE id = $1',
            values: [game.id]
          }
        },
        () => applyModerationVerdict({ task, approved: true })
      )

      expect(
        await kunCount(prisma.orm.public.game.where({ id: game.id }))
      ).toBe(0)
    })

    it('通过隐藏评论的申诉先钉住 game 行', async () => {
      const { handleAppeal } = await import('~/app/api/admin/appeal/handle')
      const admin = await newAdmin()
      const author = await newUser()
      const game = await newGame(author.id)
      const comment = await prisma.orm.public.game_comment.create({
        content: '被隐藏的游戏级评论',
        status: 2,
        user_id: author.id,
        game_id: game.id
      })
      const rejected = await prisma.orm.public.moderation_task.create({
        content_type: 'comment',
        content_id: comment.id,
        payload: {},
        status: 'rejected',
        user_id: author.id
      })
      const appeal = await prisma.orm.public.moderation_appeal.create({
        content_type: 'comment',
        content_id: comment.id,
        payload: { text: '改过的评论' },
        task_id: rejected.id,
        user_id: author.id
      })

      const result = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM game WHERE id = $1 FOR UPDATE',
            values: [game.id]
          },
          second: {
            text: 'DELETE FROM game WHERE id = $1',
            values: [game.id]
          }
        },
        () => handleAppeal({ appealId: appeal.id, approve: true }, admin)
      )

      // 游戏先删完, 申诉处理在锁下发现评论已经不在
      expect(typeof result).toBe('string')
      expect(
        await kunCount(prisma.orm.public.game.where({ id: game.id }))
      ).toBe(0)
    })

    // 钉锁靠的是 PostgreSQL 的两条行为: KEY SHARE 与 FOR NO KEY UPDATE 相容; 已经拿着 KEY
    // SHARE 的事务再取 NO KEY UPDATE 时, 不排到正在等这一行的 DELETE 后面。两条评论变更都钉着
    // 同一个 game 行、删游戏排在它们后面, 三方都要走得完。数据库升级后这里变红: 钉锁的做法
    // 要重新评估
    it('两条评论变更钉着同一个 game 行、删游戏排在后面: 各自升级到写锁, 三方都走完', async () => {
      const { updateCommentShadowBan } =
        await import('~/app/api/admin/comment/shadow-ban/shadowBan')
      const admin = await newAdmin()
      const author = await newUser()
      const game = await newGame(author.id)
      const [first, second] = await Promise.all(
        ['一', '二'].map((content) =>
          prisma.orm.public.game_comment.create({
            content,
            user_id: author.id,
            game_id: game.id
          })
        )
      )

      // 两个闸门各占一条评论行: 两次屏蔽都钉住 game 行之后停在各自的评论行上
      const [gateA, gateB, deleter, observer] = [
        await connect(),
        await connect(),
        await connect(),
        await connect()
      ]
      for (const [gate, comment] of [
        [gateA, first],
        [gateB, second]
      ] as const) {
        await gate.query('BEGIN')
        await gate.query(
          'SELECT id FROM game_comment WHERE id = $1 FOR UPDATE',
          [comment.id]
        )
      }
      const banA = updateCommentShadowBan(
        { commentId: first.id, status: 2 },
        admin
      )
      const banB = updateCommentShadowBan(
        { commentId: second.id, status: 2 },
        admin
      )
      const settled = Promise.allSettled([banA, banB])
      let gameDelete: Promise<unknown> | undefined
      try {
        const [[waiterA], [waiterB]] = [
          await waitForBlockedBy(observer, await backendPid(gateA)),
          await waitForBlockedBy(observer, await backendPid(gateB))
        ]
        // 删游戏排在两个钉锁者后面。一行上有多个持锁者时它逐个等, 这一刻等的是哪一个不定
        const gamePid = await backendPid(deleter)
        gameDelete = deleter.query('DELETE FROM game WHERE id = $1', [game.id])
        for (let i = 0; ; i++) {
          const { rows } = await observer.query<{ blockers: number[] }>(
            'SELECT pg_blocking_pids($1::int) AS blockers',
            [gamePid]
          )
          const { blockers } = rows[0]
          if (blockers.length > 0) {
            expect([waiterA.pid, waiterB.pid]).toEqual(
              expect.arrayContaining(blockers)
            )
            break
          }
          if (i > 150) {
            throw new Error('等了 3 秒删游戏的会话没有排在钉锁者后面')
          }
          await new Promise((resolve) => setTimeout(resolve, 20))
        }

        // 放行第一条: 它在别人还钉着、删游戏还等着的时候升级到写锁
        await gateA.query('COMMIT')
        await expect(banA).resolves.toEqual({})
        await gateB.query('COMMIT')
        await expect(banB).resolves.toEqual({})
        await gameDelete
      } finally {
        await gateA.query('ROLLBACK').catch(() => undefined)
        await gateB.query('ROLLBACK').catch(() => undefined)
        await settled
        await gameDelete?.catch(() => undefined)
      }

      expect(
        await kunCount(prisma.orm.public.game.where({ id: game.id }))
      ).toBe(0)
    })
  })

  describe('R9 资源删除与它下面的评论', () => {
    // 对手是一批里既有这个资源下的评论、又有同一游戏公开游戏级评论的评论批删:
    // 钉住 game 行 (KS) 并锁评论行 → game 行的写锁
    it('先锁资源下的评论行、再拿 game 行: 对手锁着资源评论去拿 game 行的写锁时不互等', async () => {
      const { deleteResource } = await import('~/app/api/game/resource/delete')
      const { kunTestActor } =
        await import('~/app/api/utils/__tests__/kunTestActor')
      const author = await newUser()
      const game = await newGame(author.id)
      const resource = await newResource(author.id, game.id)
      const comment = await prisma.orm.public.game_comment.create({
        content: '资源评论',
        user_id: author.id,
        game_id: game.id,
        resource_id: resource.id
      })

      const result = await raceAgainst(
        {
          first: {
            text: `SELECT c.id
                   FROM game_comment AS c
                   JOIN game AS g ON g.id = c.game_id
                   WHERE c.id = $1
                   FOR KEY SHARE OF g
                   FOR UPDATE OF c`,
            values: [comment.id]
          },
          second: {
            text: 'SELECT id FROM game WHERE id = $1 FOR NO KEY UPDATE',
            values: [game.id]
          }
        },
        () =>
          deleteResource(
            { resourceId: resource.id },
            kunTestActor({ uid: author.id, role: 1 })
          )
      )

      expect(result).toEqual({})
      expect(
        await kunCount(
          prisma.orm.public.game_resource.where({ id: resource.id })
        )
      ).toBe(0)
      expect(
        await kunCount(prisma.orm.public.game_comment.where({ id: comment.id }))
      ).toBe(0)
    })
  })

  describe('R6 取消收藏与删游戏', () => {
    // 对手是删游戏: game 行 → 级联的收藏关系行。取消收藏删关系行之后, 计数触发器要改 game 行:
    // 先对 game 行取 KEY SHARE 排在删游戏后面, 不能先拿着关系行再去等 game 行
    it('取消收藏先钉住 game 行: 对手拿着 game 行去级联删收藏关系时不互等', async () => {
      const { PUT } = await import('~/app/api/game/favorite/route')
      const owner = await newUser()
      const fan = await newUser()
      const game = await newGame(owner.id)
      const folder = await prisma.orm.public.user_game_favorite_folder.create({
        name: 'lock order',
        user_id: fan.id
      })
      await prisma.orm.public.user_game_favorite_folder_relation.create({
        folder_id: folder.id,
        game_id: game.id
      })
      verifyHeaderCookieMock.mockResolvedValue({ uid: fan.id })

      const response = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM game WHERE id = $1 FOR UPDATE',
            values: [game.id]
          },
          second: {
            text: 'DELETE FROM game WHERE id = $1',
            values: [game.id]
          }
        },
        () =>
          PUT(
            new Request('http://localhost/api/game/favorite', {
              method: 'PUT',
              body: JSON.stringify({
                gameId: game.id,
                folderId: folder.id,
                isAdd: false
              })
            }) as unknown as Parameters<typeof PUT>[0]
          )
      )

      // 游戏先删完, 取消收藏在锁下发现它已经不在
      expect(await response.json()).toBe('未找到 Galgame')
      expect(
        await kunCount(prisma.orm.public.game.where({ id: game.id }))
      ).toBe(0)
    })

    // 钉住之后同一条语句里触发器再把锁升到写锁: 游戏还在时照常取消
    it('没有并发时照常取消收藏, 收藏数回到 0', async () => {
      const { PUT } = await import('~/app/api/game/favorite/route')
      const owner = await newUser()
      const fan = await newUser()
      const game = await newGame(owner.id)
      const folder = await prisma.orm.public.user_game_favorite_folder.create({
        name: 'lock order',
        user_id: fan.id
      })
      await prisma.orm.public.user_game_favorite_folder_relation.create({
        folder_id: folder.id,
        game_id: game.id
      })
      verifyHeaderCookieMock.mockResolvedValue({ uid: fan.id })

      const response = await PUT(
        new Request('http://localhost/api/game/favorite', {
          method: 'PUT',
          body: JSON.stringify({
            gameId: game.id,
            folderId: folder.id,
            isAdd: false
          })
        }) as unknown as Parameters<typeof PUT>[0]
      )

      expect(await response.json()).toEqual({ added: false, isFavorite: false })
      expect(
        await prisma.orm.public.game
          .where({ id: game.id })
          .select('favorite_count')
          .firstOrThrow()
      ).toEqual({ favorite_count: 0 })
    })
  })

  describe('R6 删收藏夹与删游戏 (仍开着的逆序, 靠重试)', () => {
    // 删收藏夹经级联删收藏关系行, 计数触发器随即去改 game 行; 对手删游戏拿着 game 行去级联删
    // 同一条关系行。这一对没有关掉 (级联钉不住), 两边真的互等: 先开始等的删收藏夹被数据库回滚,
    // 它带 retry, 重放时对手已经删完
    it('删收藏夹被判死锁回滚之后重放: 游戏先删完, 收藏夹照常删掉', async () => {
      const { deleteFolder } =
        await import('~/app/api/user/profile/favorite/folder/delete')
      const owner = await newUser()
      const fan = await newUser()
      const game = await newGame(owner.id)
      const folder = await prisma.orm.public.user_game_favorite_folder.create({
        name: 'lock order',
        user_id: fan.id
      })
      await prisma.orm.public.user_game_favorite_folder_relation.create({
        folder_id: folder.id,
        game_id: game.id
      })

      const result = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM game WHERE id = $1 FOR UPDATE',
            values: [game.id]
          },
          second: {
            text: 'DELETE FROM game WHERE id = $1',
            values: [game.id]
          }
        },
        () => deleteFolder({ folderId: folder.id }, fan.id),
        { detector: 'entry' }
      )

      expect(result).toEqual({})
      expect(
        await kunCount(
          prisma.orm.public.user_game_favorite_folder.where({ id: folder.id })
        )
      ).toBe(0)
      expect(
        await kunCount(prisma.orm.public.game.where({ id: game.id }))
      ).toBe(0)
    })
  })

  describe('R10 取消评论点赞与删评论', () => {
    // 对手是删评论 (删资源同形): 钉 game 行并锁评论行 → 按链接删这条评论的站内信 → 删评论行,
    // 级联到点赞行。取消点赞是点赞行 → 这条赞的站内信: 先对评论行取 KEY SHARE 排在对手后面,
    // 不能拿着点赞行再去等站内信
    it('取消点赞先钉住评论行: 对手删掉这条赞的站内信、再去级联删点赞行时不互等', async () => {
      const { PUT } = await import('~/app/api/game/comment/like/route')
      const author = await newUser()
      const fan = await newUser()
      const game = await newGame(author.id)
      const comment = await prisma.orm.public.game_comment.create({
        content: '被点赞的评论',
        user_id: author.id,
        game_id: game.id
      })
      await prisma.orm.public.user_game_comment_like_relation.create({
        user_id: fan.id,
        comment_id: comment.id
      })
      const notice = await prisma.orm.public.user_message.create({
        type: 'like',
        content: '赞了您的评论：被点赞的评论',
        sender_id: fan.id,
        recipient_id: author.id,
        link: `/${game.unique_id}?tab=comments&commentId=${comment.id}`
      })
      verifyHeaderCookieMock.mockResolvedValue({ uid: fan.id })

      const response = await raceAgainst(
        {
          first: [
            {
              text: `SELECT c.id
                     FROM game_comment AS c
                     JOIN game AS g ON g.id = c.game_id
                     WHERE c.id = $1
                     FOR KEY SHARE OF g
                     FOR UPDATE OF c`,
              values: [comment.id]
            },
            {
              text: 'DELETE FROM user_message WHERE id = $1',
              values: [notice.id]
            }
          ],
          second: {
            text: 'DELETE FROM game_comment WHERE id = $1',
            values: [comment.id]
          }
        },
        () =>
          PUT(
            new Request('http://localhost/api/game/comment/like', {
              method: 'PUT',
              body: JSON.stringify({ commentId: comment.id, isLike: false })
            }) as unknown as Parameters<typeof PUT>[0]
          )
      )

      // 评论先删完, 取消点赞在锁下发现它已经不在
      expect(await response.json()).toBe('未找到评论')
      expect(
        await kunCount(prisma.orm.public.game_comment.where({ id: comment.id }))
      ).toBe(0)
    })
  })

  describe('删游戏收集待清理内容的时机', () => {
    const INSERT_PENDING_RESOURCE = `
      INSERT INTO game_resource
        (section, type, language, platform, emulator_type, status, user_id, game_id, updated)
      VALUES ('patch', '{patch}', '{zh-Hans}', '{windows}', '{}', 3, $1, $2, now())`

    // 对手是一次还没提交的发布: 内容行的 INSERT 经外键检查拿着 game 行的 KS, 随后写它的
    // 待审任务、提交。删游戏要是在锁住 game 行之前就收集了 id, 这条内容随级联删掉,
    // 任务却不在清理集合里, 留成孤儿
    it.each([
      {
        kind: '评论',
        insert: `INSERT INTO game_comment (content, status, user_id, game_id, updated)
                 VALUES ('窗口里提交的评论', 1, $1, $2, now())`,
        task: `INSERT INTO moderation_task (content_type, content_id, payload, user_id, updated)
               SELECT 'comment', id, '{}'::jsonb, user_id, now()
               FROM game_comment WHERE game_id = $1`
      },
      {
        kind: '评价',
        insert: `INSERT INTO game_rating (recommend, overall, status, user_id, game_id, updated)
                 VALUES ('yes', 8, 1, $1, $2, now())`,
        task: `INSERT INTO moderation_task (content_type, content_id, game_id, payload, user_id, updated)
               SELECT 'rating', id, game_id, '{}'::jsonb, user_id, now()
               FROM game_rating WHERE game_id = $1`
      },
      {
        kind: '资源',
        insert: INSERT_PENDING_RESOURCE,
        task: `INSERT INTO moderation_task (content_type, content_id, game_id, payload, user_id, updated)
               SELECT 'resource', id, game_id, '{}'::jsonb, user_id, now()
               FROM game_resource WHERE game_id = $1`
      }
    ])(
      '锁住 game 行之后才收集 ($kind): 排在前面提交的待审内容随游戏删掉, 它的任务一并清掉',
      async ({ insert, task }) => {
        const { deleteGameById } = await import('~/server/game/delete')
        const admin = await newAdmin()
        const author = await newUser()
        const game = await newGame(author.id)

        const result = await raceAgainst(
          {
            first: { text: insert, values: [author.id, game.id] },
            second: { text: task, values: [game.id] }
          },
          () => deleteGameById({ gameId: game.id }, admin)
        )

        expect(result).toEqual({})
        expect(
          await kunCount(prisma.orm.public.game.where({ id: game.id }))
        ).toBe(0)
        expect(
          await kunCount(
            prisma.orm.public.moderation_task.where({ user_id: author.id })
          )
        ).toBe(0)
      }
    )

    // 链接同理: 对手发布的新资源带一条 s3 链接。资源与链接读在 game 行锁之前的话, 对象随级联
    // 失去最后一个引用, 却没有进删除出箱
    it('锁住 game 行之后才读资源与链接: 排在前面提交的新资源的 s3 对象进删除出箱', async () => {
      const { deleteGameById } = await import('~/server/game/delete')
      const admin = await newAdmin()
      const author = await newUser()
      const game = await newGame(author.id)
      const s3Key = `patch/lock-order/${randomUUID()}.zip`

      try {
        const result = await raceAgainst(
          {
            first: {
              text: INSERT_PENDING_RESOURCE,
              values: [author.id, game.id]
            },
            second: {
              text: `INSERT INTO game_resource_link (storage, s3_key, content, resource_id, updated)
                     SELECT 's3', $2, 'https://example.com/window.zip', id, now()
                     FROM game_resource WHERE game_id = $1`,
              values: [game.id, s3Key]
            }
          },
          () => deleteGameById({ gameId: game.id }, admin)
        )

        expect(result).toEqual({})
        expect(
          await kunCount(prisma.orm.public.game.where({ id: game.id }))
        ).toBe(0)
        expect(
          await kunCount(
            prisma.orm.public.s3_deletion_outbox.where({ s3_key: s3Key })
          )
        ).toBe(1)
      } finally {
        // 出箱行不随 user 级联
        await prisma.orm.public.s3_deletion_outbox
          .where({ s3_key: s3Key })
          .deleteAndCount()
      }
    })
  })
})
