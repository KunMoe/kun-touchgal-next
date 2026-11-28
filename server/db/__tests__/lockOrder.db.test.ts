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

// 取锁顺序在真实 PostgreSQL 上的两事务复现 (运行方式见 dbContract.ts)。每个用例对应
// server/db/locks.ts 的 LOCK_PROTOCOL 里一条已关闭的逆序。
//
// 写法: 「对手」是一条原生连接, 按对面那条路径的先后取两把锁; 被测的真实入口夹在两步之间
// 起跑。入口得停在对手的第一把锁上, 而且此时手里没有对手第二步要的东西 —— 否则两边互等,
// 数据库过 deadlock_timeout (1 秒) 判死锁回滚其一, 对手的语句或被测入口抛 40P01, 用例变红。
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
    // Galgame、资源、评论都随 user 级联
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
    createdUserIds = []
    redis.reset()
    verifyHeaderCookieMock.mockReset()
    moderation.enabled = false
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

  // 等到恰有一个会话排在锁上。观察用的连接不开事务: pg_stat_activity 在同一个事务里读到的
  // 是第一次读取时的快照
  const waitForLockWaiter = async (observer: pg.Client) => {
    for (let i = 0; ; i++) {
      const { rows } = await observer.query<Session>(
        `SELECT pid, wait_event_type, query
         FROM pg_stat_activity
         WHERE datname = current_database() AND pid <> pg_backend_pid()`
      )
      const waiting = rows.filter((row) => row.wait_event_type === 'Lock')
      if (waiting.length === 1) {
        return waiting[0]
      }
      // 上限要低于用例的超时 (默认 5 秒), 否则先到的是超时, 这条带现场的错误出不来
      if (i > 150) {
        throw new Error(
          `等了 3 秒有 ${waiting.length} 个会话排在锁上: ${JSON.stringify(rows)}`
        )
      }
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }

  // 对手先取 first, 被测入口起跑并停在它上面, 对手再取 second 并提交
  const raceAgainst = async <T>(
    rivalLocks: { first: Statement; second: Statement },
    run: () => Promise<T>
  ) => {
    const [rival, observer] = [await connect(), await connect()]
    await rival.query('BEGIN')
    await rival.query(rivalLocks.first.text, rivalLocks.first.values)

    const pending = run()
    const settled = Promise.allSettled([pending])
    try {
      await waitForLockWaiter(observer)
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
    const user = await prisma.user.create({
      data: {
        name: randomUUID().slice(0, 17),
        email: `${randomUUID()}@example.com`,
        password: 'hash',
        role
      }
    })
    createdUserIds.push(user.id)
    return user
  }

  const newPatch = (userId: number) =>
    prisma.patch.create({
      data: {
        unique_id: randomUUID().slice(0, 8),
        name: 'lock order',
        user_id: userId
      }
    })

  const newResource = (userId: number, patchId: number) =>
    prisma.patch_resource.create({
      data: {
        section: 'galgame',
        type: ['pc'],
        language: ['zh-Hans'],
        platform: ['windows'],
        emulator_type: [],
        user_id: userId,
        patch_id: patchId,
        links: {
          create: [
            {
              storage: 'user',
              size: '1 GB',
              content: 'https://example.com/file',
              sort_order: 0
            }
          ]
        }
      },
      include: { links: true }
    })

  describe('R1 下载计数', () => {
    // 对手是任何「资源行 → patch 行」的路径 (资源编辑、删除、迁移、删游戏)
    it('先碰资源行、最后才碰 patch 行: 对手锁着资源行去拿 patch 行时不互等', async () => {
      const { PUT } = await import('~/app/api/patch/resource/download/route')
      const owner = await newUser()
      const patch = await newPatch(owner.id)
      const resource = await newResource(owner.id, patch.id)
      const [link] = resource.links
      verifyHeaderCookieMock.mockResolvedValue({ uid: owner.id })

      const response = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM patch_resource WHERE id = $1 FOR UPDATE',
            values: [resource.id]
          },
          second: {
            text: 'SELECT id FROM patch WHERE id = $1 FOR NO KEY UPDATE',
            values: [patch.id]
          }
        },
        () =>
          PUT(
            new Request('http://localhost/api/patch/resource/download', {
              method: 'PUT',
              body: JSON.stringify({
                patchId: patch.id,
                resourceId: resource.id,
                linkId: link.id
              })
            }) as unknown as Parameters<typeof PUT>[0]
          )
      )

      expect(await response.json()).toEqual({})
      expect(
        await prisma.patch_resource.findUnique({
          where: { id: resource.id },
          select: {
            download: true,
            patch: { select: { download: true } },
            links: { select: { download: true } }
          }
        })
      ).toEqual({
        download: 1,
        patch: { download: 1 },
        links: [{ download: 1 }]
      })
    })
  })

  describe('R2 发布被拦截的资源', () => {
    // 对手是收回发布奖励的资源删除: patch 行 → 作者的 user 行。被拦截的资源不触发计数,
    // INSERT 之后第一次碰 patch 行是写 resource_update_time
    it('发奖励排在 patch 行之后: 对手锁着 patch 行去扣作者的萌萌点时不互等', async () => {
      const { createPatchResource } =
        await import('~/app/api/patch/resource/create')
      const { kunTestActor } =
        await import('~/app/api/utils/__tests__/kunTestActor')
      const author = await newUser()
      const patch = await newPatch(author.id)
      // 已有一条资源: 新发布的不走首个资源的人工初审, 而是送审并被拦截
      await newResource(author.id, patch.id)
      moderation.enabled = true
      const before = await prisma.user.findUniqueOrThrow({
        where: { id: author.id },
        select: { moemoepoint: true }
      })

      const created = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM patch WHERE id = $1 FOR NO KEY UPDATE',
            values: [patch.id]
          },
          second: {
            text: 'UPDATE "user" SET moemoepoint = moemoepoint - 3 WHERE id = $1',
            values: [author.id]
          }
        },
        () =>
          createPatchResource(
            {
              patchId: patch.id,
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
        await prisma.user.findUniqueOrThrow({
          where: { id: author.id },
          select: { moemoepoint: true }
        })
      ).toEqual(before)
    })
  })

  describe('R3 资源删除与资源评论的审核任务', () => {
    // 对手是对资源评论的审核裁决: 评论行 → 任务行
    it('评论的待审任务在评论行随资源级联删掉之后才清: 对手锁着评论行去认领任务时不互等', async () => {
      const { deleteResource } = await import('~/app/api/patch/resource/delete')
      const { kunTestActor } =
        await import('~/app/api/utils/__tests__/kunTestActor')
      const author = await newUser()
      const patch = await newPatch(author.id)
      const resource = await newResource(author.id, patch.id)
      const comment = await prisma.patch_comment.create({
        data: {
          content: '资源评论',
          status: 1,
          user_id: author.id,
          patch_id: patch.id,
          resource_id: resource.id
        }
      })
      const task = await prisma.moderation_task.create({
        data: {
          content_type: 'comment',
          content_id: comment.id,
          payload: {},
          user_id: author.id
        }
      })

      const result = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM patch_comment WHERE id = $1 FOR UPDATE',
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
        await prisma.patch_comment.count({ where: { id: comment.id } })
      ).toBe(0)
      // 对手先认领了任务: 它已有结论, 留作历史
      expect(
        await prisma.moderation_task.findUnique({
          where: { id: task.id },
          select: { status: true }
        })
      ).toEqual({ status: 'approved' })
    })

    // 上一条里任务被对手改成了有结论的。没有对手时, 待审的任务与待处理的申诉仍要被清掉
    it('没有并发时资源评论的待审任务与待处理申诉随资源删除清掉', async () => {
      const { deleteResource } = await import('~/app/api/patch/resource/delete')
      const { kunTestActor } =
        await import('~/app/api/utils/__tests__/kunTestActor')
      const author = await newUser()
      const patch = await newPatch(author.id)
      const resource = await newResource(author.id, patch.id)
      const comment = await prisma.patch_comment.create({
        data: {
          content: '资源评论',
          status: 2,
          user_id: author.id,
          patch_id: patch.id,
          resource_id: resource.id
        }
      })
      const task = await prisma.moderation_task.create({
        data: {
          content_type: 'comment',
          content_id: comment.id,
          payload: {},
          user_id: author.id
        }
      })
      // 申诉挂在一条已被拒绝的任务上
      const rejected = await prisma.moderation_task.create({
        data: {
          content_type: 'comment',
          content_id: comment.id,
          payload: {},
          status: 'rejected',
          user_id: author.id
        }
      })
      const appeal = await prisma.moderation_appeal.create({
        data: {
          content_type: 'comment',
          content_id: comment.id,
          payload: { text: '改过的评论' },
          task_id: rejected.id,
          user_id: author.id
        }
      })

      await expect(
        deleteResource(
          { resourceId: resource.id },
          kunTestActor({ uid: author.id, role: 1 })
        )
      ).resolves.toEqual({})

      expect(
        await prisma.moderation_task.count({ where: { id: task.id } })
      ).toBe(0)
      expect(
        await prisma.moderation_appeal.count({ where: { id: appeal.id } })
      ).toBe(0)
    })
  })

  describe('R4 删游戏与评论的变更', () => {
    // 对手是删游戏: patch 行 → 级联的评论行。评论一侧先对 patch 行取 KEY SHARE 排在它后面,
    // 不能先锁评论行、再经计数触发器去改 patch 行
    it('屏蔽公开评论先钉住 patch 行: 对手拿着 patch 行去级联删评论时不互等', async () => {
      const { updateCommentShadowBan } =
        await import('~/app/api/admin/comment/shadow-ban/shadowBan')
      const admin = await newUser(4)
      const author = await newUser()
      const patch = await newPatch(author.id)
      const comment = await prisma.patch_comment.create({
        data: {
          content: '公开的补丁级评论',
          user_id: author.id,
          patch_id: patch.id
        }
      })

      const result = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM patch WHERE id = $1 FOR UPDATE',
            values: [patch.id]
          },
          second: {
            text: 'DELETE FROM patch WHERE id = $1',
            values: [patch.id]
          }
        },
        () =>
          updateCommentShadowBan({ commentId: comment.id, status: 2 }, admin.id)
      )

      // 游戏先删完, 屏蔽在锁下发现评论已经不在
      expect(result).toBe('未找到该评论')
      expect(await prisma.patch.count({ where: { id: patch.id } })).toBe(0)
    })

    // 这两个入口自己先锁评论行、再调命令: 命令里的钉锁排在评论行之后就晚了, 入口要自己先钉
    it('作者删除自己的公开评论先钉住 patch 行', async () => {
      const { deleteComment } = await import('~/app/api/patch/comment/delete')
      const { kunTestActor } =
        await import('~/app/api/utils/__tests__/kunTestActor')
      const author = await newUser()
      const patch = await newPatch(author.id)
      const comment = await prisma.patch_comment.create({
        data: {
          content: '公开的补丁级评论',
          user_id: author.id,
          patch_id: patch.id
        }
      })

      const result = await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM patch WHERE id = $1 FOR UPDATE',
            values: [patch.id]
          },
          second: {
            text: 'DELETE FROM patch WHERE id = $1',
            values: [patch.id]
          }
        },
        () =>
          deleteComment(
            { commentId: comment.id },
            kunTestActor({ uid: author.id, role: 1 })
          )
      )

      expect(typeof result).toBe('string')
      expect(await prisma.patch.count({ where: { id: patch.id } })).toBe(0)
    })

    it('审核通过待审的评论先钉住 patch 行', async () => {
      const { applyModerationVerdict } =
        await import('~/server/moderation/apply')
      const author = await newUser()
      const patch = await newPatch(author.id)
      const comment = await prisma.patch_comment.create({
        data: {
          content: '待审的补丁级评论',
          status: 1,
          user_id: author.id,
          patch_id: patch.id
        }
      })
      const task = await prisma.moderation_task.create({
        data: {
          content_type: 'comment',
          content_id: comment.id,
          payload: {
            v: 2,
            segments: [{ label: '评论', kind: 'markdown', value: '待审' }]
          },
          user_id: author.id
        }
      })

      // 不抛死锁即可: 游戏先删完, 裁决在锁下发现评论已经不在
      await raceAgainst(
        {
          first: {
            text: 'SELECT id FROM patch WHERE id = $1 FOR UPDATE',
            values: [patch.id]
          },
          second: {
            text: 'DELETE FROM patch WHERE id = $1',
            values: [patch.id]
          }
        },
        () => applyModerationVerdict({ task, approved: true })
      )

      expect(await prisma.patch.count({ where: { id: patch.id } })).toBe(0)
    })
  })
})
