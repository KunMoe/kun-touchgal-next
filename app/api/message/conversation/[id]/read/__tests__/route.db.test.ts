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

// 标已读与发送、删除会话交错时在真实 PostgreSQL 上的结果 (运行方式见
// server/db/__tests__/dbContract.ts)。已读是一条不开事务的条件更新 (形状见同目录的
// route.sql.test.ts), 它只与碰同一行的写者在行锁上排队: 发送事务的递增在它之前提交就一并
// 清零, 还没递增就不等、递增随后落地 (读者没看到那条消息, 角标该是 1); 删除在它之前提交
// 就命中 0 行。发送事务用原生连接照 sendMessage 发出的两条语句拆开执行, 才能停在两条之间

const { verifyHeaderCookieMock, invalidateUnreadMock } = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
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

// 未读缓存与角标重算在 Redis 里, 与这里要看的事无关
vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))

vi.mock('~/app/api/message/unread/service', () => ({
  getUnreadMessageStatus: vi.fn().mockResolvedValue({ recomputed: true })
}))

describe.skipIf(!dbContractUrl)('mark-read races on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let PUT: typeof import('~/app/api/message/conversation/[id]/read/route').PUT
  let createdUserIds: number[] = []
  const clients: pg.Client[] = []

  beforeAll(async () => {
    prisma = await openDbContract()
    ;({ PUT } = await import('~/app/api/message/conversation/[id]/read/route'))
  })

  afterEach(async () => {
    // 先收连接: 失败的用例可能还握着行锁, 不收的话下面的删除会一直等
    await Promise.all(clients.splice(0).map((client) => client.end()))
    // 会话与消息随 user 级联
    await prisma.orm.public.user
      .where((user) => user.id.in(createdUserIds))
      .deleteAndCount()
    createdUserIds = []
    invalidateUnreadMock.mockReset()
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

  // a 发给 b 的会话, b 已有 2 条未读
  const setup = async () => {
    const [a, b] = [await newUser(), await newUser()]
    const conversation = await prisma.orm.public.user_conversation.create({
      user_a_id: a.id,
      user_b_id: b.id,
      user_b_unread_count: 2
    })
    return { a, b, conversationId: conversation.id }
  }

  const unreadCounts = (id: number) =>
    prisma.orm.public.user_conversation
      .where({ id })
      .select('user_a_unread_count', 'user_b_unread_count')
      .first()

  const markRead = (uid: number, conversationId: number) => {
    verifyHeaderCookieMock.mockResolvedValue({ uid })
    return PUT({} as never, {
      params: Promise.resolve({ id: String(conversationId) })
    })
  }

  // sendMessage 事务里的两条写入: 插入消息 (外键检查对会话行取 FOR KEY SHARE), 再递增
  // 收件人那一列 (对会话行取 FOR NO KEY UPDATE)
  const insertMessage = (
    client: pg.Client,
    conversationId: number,
    senderId: number
  ) =>
    client.query<{ id: number; created: Date }>(
      `INSERT INTO user_private_message (conversation_id, sender_id, content, updated)
       VALUES ($1, $2, 'x', now()) RETURNING id, created`,
      [conversationId, senderId]
    )
  const bumpUserB = (
    client: pg.Client,
    conversationId: number,
    message: { id: number; created: Date }
  ) =>
    client.query(
      `UPDATE user_conversation SET last_message_id = $1, last_message_time = $2,
         user_b_unread_count = user_b_unread_count + 1, updated = now() WHERE id = $3`,
      [message.id, message.created, conversationId]
    )

  it('发送事务已递增、未提交: 已读排在行锁后面, 发送提交后再清零, 两端都是 0', async () => {
    const { a, b, conversationId } = await setup()
    const [sender, observer] = [await connect(), await connect()]
    await sender.query('BEGIN')
    const { rows } = await insertMessage(sender, conversationId, a.id)
    await bumpUserB(sender, conversationId, rows[0])

    const pending = markRead(b.id, conversationId)
    await waitForLockWaiters(observer, 1)
    await sender.query('COMMIT')

    expect(await (await pending).json()).toEqual({ recomputed: true })
    await expect(unreadCounts(conversationId)).resolves.toEqual({
      user_a_unread_count: 0,
      user_b_unread_count: 0
    })
  })

  // 外键检查取的 FOR KEY SHARE 与已读的 FOR NO KEY UPDATE 相容, 已读不等这条还没提交的消息
  it('发送事务插入了消息、还没递增: 已读不等待, 递增随后落地, 角标为 1', async () => {
    const { a, b, conversationId } = await setup()
    const sender = await connect()
    await sender.query('BEGIN')
    const { rows } = await insertMessage(sender, conversationId, a.id)

    const res = await markRead(b.id, conversationId)
    expect(await res.json()).toEqual({ recomputed: true })
    await expect(unreadCounts(conversationId)).resolves.toEqual({
      user_a_unread_count: 0,
      user_b_unread_count: 0
    })

    await bumpUserB(sender, conversationId, rows[0])
    await sender.query('COMMIT')
    await expect(unreadCounts(conversationId)).resolves.toEqual({
      user_a_unread_count: 0,
      user_b_unread_count: 1
    })
  })

  it('删除会话的事务在途: 已读排在行锁后面, 删除提交后回「会话不存在」, 不失效缓存', async () => {
    const { b, conversationId } = await setup()
    const [deleter, observer] = [await connect(), await connect()]
    await deleter.query('BEGIN')
    await deleter.query('DELETE FROM user_conversation WHERE id = $1', [
      conversationId
    ])

    const pending = markRead(b.id, conversationId)
    await waitForLockWaiters(observer, 1)
    await deleter.query('COMMIT')

    expect(await (await pending).json()).toBe('会话不存在')
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })
})
