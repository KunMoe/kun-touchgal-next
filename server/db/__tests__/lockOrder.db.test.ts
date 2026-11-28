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
})
