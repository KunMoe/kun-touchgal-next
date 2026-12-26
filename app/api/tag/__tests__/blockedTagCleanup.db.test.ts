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

// 删除标签时清理 user.blocked_tag_ids 的真实 PostgreSQL 契约 (运行方式见
// server/db/__tests__/dbContract.ts):
// 1. 0034 的 AFTER DELETE 语句级触发器: 单删、批量删、0 行删、保序、全删变空数组
// 2. 0033 的部分 GIN 索引能被受影响用户查询命中
// 3. deleteTag ↔ addBlockedTag / deleteTag ↔ deleteTag 并发下既不死锁也不残留死 id

const {
  verifyHeaderCookieMock,
  invalidateUserSessionMock,
  invalidateUserSessionsMock,
  invalidateTagListCacheMock,
  kickSearchOutboxDrainMock,
  invalidateGameContentCacheMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  invalidateUserSessionMock: vi.fn(),
  invalidateUserSessionsMock: vi.fn(),
  invalidateTagListCacheMock: vi.fn(),
  kickSearchOutboxDrainMock: vi.fn(),
  invalidateGameContentCacheMock: vi.fn()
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

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: invalidateUserSessionMock,
  invalidateUserSessions: invalidateUserSessionsMock
}))

vi.mock('~/server/tag/cache', () => ({
  invalidateTagListCache: invalidateTagListCacheMock
}))

vi.mock('~/server/search/sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/server/search/sync')>()
  return {
    ...actual,
    kickSearchOutboxDrain: kickSearchOutboxDrainMock
  }
})

vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCacheByGameId: invalidateGameContentCacheMock
}))

const waitUntilBlockedBy = async (holder: pg.Client) => {
  const deadline = Date.now() + 3000
  while (Date.now() < deadline) {
    const { rows } = await holder.query<{ waiting: number }>(
      `SELECT COUNT(*)::int AS waiting
       FROM pg_stat_activity
       WHERE datname = current_database()
         AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`
    )
    if (rows[0].waiting > 0) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('timed out waiting for peer transaction to block on holder')
}

describe.skipIf(!dbContractUrl)(
  'game_tag deletion blocked_tag_ids cleanup on real PostgreSQL',
  () => {
    let prisma: Awaited<ReturnType<typeof openDbContract>>
    let deleteTag: typeof import('~/app/api/tag/delete').deleteTag
    let POST: typeof import('~/app/api/user/setting/blocked-tag/route').POST
    let createdUserIds: number[] = []
    let tagBaseline = 0
    const extraClients: pg.Client[] = []

    beforeAll(async () => {
      prisma = await openDbContract()
      ;({ deleteTag } = await import('~/app/api/tag/delete'))
      ;({ POST } = await import('~/app/api/user/setting/blocked-tag/route'))
      const newest = await prisma.orm.public.game_tag
        .select('id')
        .orderBy((tag) => tag.id.desc())
        .first()
      tagBaseline = newest?.id ?? 0
    })

    afterEach(async () => {
      for (const client of extraClients.splice(0)) {
        await client.query('ROLLBACK').catch(() => {})
        await client.end().catch(() => {})
      }
      await prisma.orm.public.user
        .where((user) => user.id.in(createdUserIds))
        .deleteAndCount()
      await prisma.orm.public.game_tag
        .where((tag) => tag.id.gt(tagBaseline))
        .deleteAndCount()
      createdUserIds = []
      vi.clearAllMocks()
    })

    afterAll(async () => {
      await closeDbContract()
    })

    const openRawClient = async () => {
      const client = new pg.Client({ connectionString: dbContractUrl })
      await client.connect()
      extraClients.push(client)
      return client
    }

    const newUser = async (blockedTagIds: number[] = []) => {
      const user = await prisma.orm.public.user.select('id').create({
        name: randomUUID().slice(0, 17),
        email: `${randomUUID()}@example.com`,
        password: 'x',
        blocked_tag_ids: blockedTagIds
      })
      createdUserIds.push(user.id)
      return user
    }

    const newTag = (label: string) =>
      prisma.orm.public.game_tag.create({
        name: `x14-${randomUUID().slice(0, 8)}-${label}`
      })

    const blockedIdsOf = async (uid: number) =>
      (
        await prisma.orm.public.user
          .where({ id: uid })
          .select('blocked_tag_ids')
          .firstOrThrow()
      ).blocked_tag_ids

    const addBlockedTagRequest = (tagId: number) =>
      new Request('http://localhost/api/user/setting/blocked-tag', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tagId })
      }) as unknown as Parameters<typeof POST>[0]

    it('deleteTag 经触发器按原顺序移除死 id、全删变空数组，并仅失效受影响用户会话', async () => {
      const tagA = await newTag('a')
      const tagB = await newTag('b')
      const tagC = await newTag('c')

      // 按非升序存放, 验证清理后剩余标签顺序不变
      const multiUser = await newUser([tagC.id, tagB.id, tagA.id])
      const onlyDeletedUser = await newUser([tagB.id])
      const unaffectedUser = await newUser([tagA.id])
      const emptyUser = await newUser([])

      await expect(deleteTag(tagB.id)).resolves.toEqual({})

      await expect(blockedIdsOf(multiUser.id)).resolves.toEqual([
        tagC.id,
        tagA.id
      ])
      await expect(blockedIdsOf(onlyDeletedUser.id)).resolves.toEqual([])
      await expect(blockedIdsOf(unaffectedUser.id)).resolves.toEqual([tagA.id])
      await expect(blockedIdsOf(emptyUser.id)).resolves.toEqual([])

      expect(invalidateUserSessionsMock).toHaveBeenCalledTimes(1)
      expect(
        [...invalidateUserSessionsMock.mock.calls[0][0]].sort((a, b) => a - b)
      ).toEqual([multiUser.id, onlyDeletedUser.id].sort((a, b) => a - b))
    })

    it('批量 DELETE 多个标签与 0 行 DELETE 均由语句级触发器正确处理', async () => {
      const tagA = await newTag('batch-a')
      const tagB = await newTag('batch-b')
      const tagC = await newTag('batch-c')
      const user = await newUser([tagC.id, tagA.id, tagB.id])

      // 0 行删除不报错也不改动数据
      await prisma.orm.public.game_tag.where({ id: -1 }).deleteAndCount()
      await expect(blockedIdsOf(user.id)).resolves.toEqual([
        tagC.id,
        tagA.id,
        tagB.id
      ])

      // 一次语句删两个标签
      await prisma.orm.public.game_tag
        .where((tag) => tag.id.in([tagA.id, tagC.id]))
        .deleteAndCount()
      await expect(blockedIdsOf(user.id)).resolves.toEqual([tagB.id])
    })

    // 语句照抄 0034 触发器里的那一条, 看的是「能不能」走部分索引。表几乎是空的, 按 user_pkey 顺着
    // ORDER BY 读完全表也很便宜, 选哪边取决于 autovacuum 有没有先更新过 user 的统计信息; 所以顺扫与
    // 普通索引扫描都关掉 (GIN 只走位图扫描, 不受影响), 谓词与部分索引对不上时这一例仍然变红
    it('0033 的部分 GIN 索引能被查询计划命中', async () => {
      const client = await openRawClient()
      await client.query('BEGIN')
      await client.query('SET LOCAL enable_seqscan = off')
      await client.query('SET LOCAL enable_indexscan = off')
      const { rows } = await client.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN
         SELECT id
         FROM "user"
         WHERE cardinality("blocked_tag_ids") > 0
           AND "blocked_tag_ids" && ARRAY[1]::int[]
         ORDER BY id`
      )
      await client.query('ROLLBACK')
      const plan = rows.map((row) => row['QUERY PLAN']).join('\n')
      expect(plan).toContain('user_blocked_tag_ids_gin_idx')
    })

    it('并发 addBlockedTag(T) 与 deleteTag(T): 无论谁先拿到标签锁，库里都不会残留死 id', async () => {
      const tag = await newTag('race-same')
      const user = await newUser([])
      verifyHeaderCookieMock.mockResolvedValue({ uid: user.id })

      // 情形 1: 外部连接先持 game_tag 的 FOR KEY SHARE (模拟 addBlockedTag 先到)
      // deleteTag 在 game_tag 锁上等待, 放行后 deleteTag 删掉并清理
      const blocker = await openRawClient()
      await blocker.query('BEGIN')
      await blocker.query(
        'SELECT id FROM "game_tag" WHERE id = $1 FOR KEY SHARE',
        [tag.id]
      )
      await blocker.query(
        'UPDATE "user" SET blocked_tag_ids = ARRAY[$1::int] WHERE id = $2',
        [tag.id, user.id]
      )

      const deletePromise = deleteTag(tag.id)
      await waitUntilBlockedBy(blocker)
      await blocker.query('COMMIT')

      await expect(deletePromise).resolves.toEqual({})
      await expect(blockedIdsOf(user.id)).resolves.toEqual([])

      // 情形 2: deleteTag 先持 game_tag 的 FOR UPDATE, addBlockedTag 排在后面
      const tag2 = await newTag('race-same-2')
      const holder = await openRawClient()
      await holder.query('BEGIN')
      await holder.query('SELECT id FROM "game_tag" WHERE id = $1 FOR UPDATE', [
        tag2.id
      ])

      const addPromise = POST(addBlockedTagRequest(tag2.id))
      await waitUntilBlockedBy(holder)
      await holder.query('DELETE FROM "game_tag" WHERE id = $1', [tag2.id])
      await holder.query('COMMIT')

      const response = await addPromise
      expect(await response.json()).toBe('未找到标签')
      await expect(blockedIdsOf(user.id)).resolves.toEqual([])
    })

    it('并发 addBlockedTag(B) 与 deleteTag(A): 互不覆盖，A 被清且 B 保留', async () => {
      const tagA = await newTag('race-a')
      const tagB = await newTag('race-b')
      const user = await newUser([tagA.id])
      verifyHeaderCookieMock.mockResolvedValue({ uid: user.id })

      const [addRes, delRes] = await Promise.all([
        POST(addBlockedTagRequest(tagB.id)).then((res) => res.json()),
        deleteTag(tagA.id)
      ])

      expect(delRes).toEqual({})
      expect(typeof addRes).toBe('object')
      await expect(blockedIdsOf(user.id)).resolves.toEqual([tagB.id])
    })

    it('并发 deleteTag(A) 与 deleteTag(B) 作用在同一批用户上时不死锁且两者都清干净', async () => {
      const tagA = await newTag('concurrent-a')
      const tagB = await newTag('concurrent-b')
      const tagKeep = await newTag('concurrent-keep')
      const users = await Promise.all([
        newUser([tagA.id, tagB.id, tagKeep.id]),
        newUser([tagB.id, tagKeep.id, tagA.id]),
        newUser([tagA.id, tagB.id])
      ])

      const [resA, resB] = await Promise.all([
        deleteTag(tagA.id),
        deleteTag(tagB.id)
      ])

      expect(resA).toEqual({})
      expect(resB).toEqual({})
      await expect(blockedIdsOf(users[0].id)).resolves.toEqual([tagKeep.id])
      await expect(blockedIdsOf(users[1].id)).resolves.toEqual([tagKeep.id])
      await expect(blockedIdsOf(users[2].id)).resolves.toEqual([])
    })
  }
)
