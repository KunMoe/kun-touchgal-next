import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dbContractUrl, openDbContract } from '~/server/db/__tests__/dbContract'

// 工单搬迁的两份迁移 (db/migrations/0025、0026) 在真实 PostgreSQL 上的结果 (运行方式见
// server/db/__tests__/dbContract.ts)。迁移文件原样执行: 在一条连接的事务里造好 user_message
// 里的来源行, 执行文件, 读两张新表, 最后回滚, 库里什么都不留。
// 钉住的是搬迁规则: 哪些行算工单、状态怎么映射、正文的表头怎么去掉 (两种历史格式、只认第一行、
// 反查不到游戏保留原文)、重复执行不多搬, 以及 0026 补上切换窗口里旧代码新写的与新处理的、
// 不覆盖新代码已经处理过的

const migration = (file: string) =>
  readFileSync(
    new URL(`../../../db/migrations/${file}`, import.meta.url),
    'utf8'
  )

const BACKFILL = migration('0025_ticket_backfill.sql')
const CATCHUP = migration('0026_ticket_backfill_catchup.sql')
const CLEANUP = migration('0027_ticket_legacy_rows_delete.sql')

const BEFORE = '2026-03-01 10:00:00.123'
const HANDLED = '2026-03-02 11:30:00.456'
const WINDOW = '2026-12-08 09:00:00.789'

describe.skipIf(!dbContractUrl)('ticket backfill migrations', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let client: pg.Client

  beforeAll(async () => {
    // 只为入口的三道防线 (回环地址、库名、user 表为空); 下面的读写都走自己的连接
    prisma = await openDbContract()
    client = new pg.Client({ connectionString: dbContractUrl })
    await client.connect()
  })

  afterAll(async () => {
    await client?.end()
    await prisma?.$disconnect()
  })

  const one = async <T>(sql: string, params: unknown[] = []) =>
    (await client.query(sql, params)).rows[0] as T

  const newUser = async () =>
    (
      await one<{ id: number }>(
        `INSERT INTO "user" (name, email, password, updated)
         VALUES ($1, $2, 'hash', now()) RETURNING id`,
        [randomUUID().slice(0, 17), `${randomUUID()}@example.com`]
      )
    ).id

  const newPatch = async (userId: number) => {
    const uniqueId = randomUUID().replace(/-/g, '').slice(0, 8)
    const { id } = await one<{ id: number }>(
      `INSERT INTO patch (unique_id, name, user_id, updated)
       VALUES ($1, '搬迁', $2, now()) RETURNING id`,
      [uniqueId, userId]
    )
    return { id, uniqueId }
  }

  const message = async (row: {
    type: string
    content: string
    status: number
    sender: number | null
    recipient: number | null
    link?: string
    updated?: string
  }) =>
    (
      await one<{ id: number }>(
        `INSERT INTO user_message (type, content, status, link, sender_id, recipient_id, created, updated)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [
          row.type,
          row.content,
          row.status,
          row.link ?? '',
          row.sender,
          row.recipient,
          BEFORE,
          row.updated ?? BEFORE
        ]
      )
    ).id

  const applications = async () =>
    (
      await client.query(
        `SELECT legacy_message_id AS legacy, user_id, status, reason, handler_id,
                handled_at::text AS handled_at, created::text AS created, updated::text AS updated
         FROM creator_application ORDER BY id`
      )
    ).rows

  const feedbacks = async () =>
    (
      await client.query(
        `SELECT legacy_message_id AS legacy, user_id, patch_id, status, content, handler_reply,
                handled_at::text AS handled_at
         FROM user_feedback ORDER BY id`
      )
    ).rows

  it('搬存量、补切换窗口, 两份都可以重复执行', async () => {
    await client.query('BEGIN')
    try {
      const [alice, bob, carol, dave] = [
        await newUser(),
        await newUser(),
        await newUser(),
        await newUser()
      ]
      const game = await newPatch(alice)
      const goneUniqueId = 'zzzzzzzz'

      // 申请: 0 / 1 → pending, 2 → approved, 3 → declined; 发给用户的结果通知不是工单
      const pendingApply = await message({
        type: 'apply',
        content: '申请成为创作者',
        status: 0,
        sender: alice,
        recipient: null
      })
      const readApply = await message({
        type: 'apply',
        content: '申请成为创作者',
        status: 1,
        sender: dave,
        recipient: null
      })
      const approvedApply = await message({
        type: 'apply',
        content: '申请成为创作者',
        status: 2,
        sender: bob,
        recipient: null,
        updated: HANDLED
      })
      const declinedApply = await message({
        type: 'apply',
        content: '申请成为创作者',
        status: 3,
        sender: carol,
        recipient: null,
        updated: HANDLED
      })
      await message({
        type: 'apply',
        content: '恭喜，您的创作者申请已通过！',
        status: 0,
        sender: null,
        recipient: bob
      })

      // 反馈: 新格式的正文里带空行, 还带着与表头同样的字, 只有第一行的表头被去掉 (P06-04)
      const newBody = '第一段\n\n第二段: 某人 对「某游戏」提交了反馈\n\n第三段'
      const newFormat = await message({
        type: 'feedback',
        content: `alice 对「搬迁」提交了反馈\n\n${newBody}`,
        status: 0,
        sender: alice,
        recipient: null,
        link: `/${game.uniqueId}`
      })
      const legacyFormat = await message({
        type: 'feedback',
        content:
          '用户: bob 对 游戏: 搬迁 提交了一个反馈\n\n反馈内容\n\n解压要密码\n',
        status: 1,
        sender: bob,
        recipient: null,
        link: `/${game.uniqueId}`,
        updated: HANDLED
      })
      // 反查不到游戏: 保留整段原文 (游戏名只在里面)
      const goneGame = await message({
        type: 'feedback',
        content: 'carol 对「已删除的游戏」提交了反馈\n\n打不开',
        status: 0,
        sender: carol,
        recipient: null,
        link: `/${goneUniqueId}`
      })
      const emptyLink = await message({
        type: 'feedback',
        content:
          '用户: dave 对 游戏: 没有链接 提交了一个反馈\n\n反馈内容\n\n缺资源',
        status: 0,
        sender: dave,
        recipient: null
      })
      await message({
        type: 'feedback',
        content: '您的反馈已处理\n\n反馈内容：打不开\n处理回复：无处理留言',
        status: 0,
        sender: null,
        recipient: carol
      })
      await message({
        type: 'comment',
        content: '一条评论通知',
        status: 0,
        sender: alice,
        recipient: bob
      })

      await client.query(BACKFILL)
      await client.query(BACKFILL)

      const handledAt = HANDLED
      expect(await applications()).toEqual([
        {
          legacy: pendingApply,
          user_id: alice,
          status: 'pending',
          reason: '',
          handler_id: null,
          handled_at: null,
          created: BEFORE,
          updated: BEFORE
        },
        expect.objectContaining({
          legacy: readApply,
          user_id: dave,
          status: 'pending',
          handled_at: null
        }),
        expect.objectContaining({
          legacy: approvedApply,
          user_id: bob,
          status: 'approved',
          handled_at: handledAt
        }),
        expect.objectContaining({
          legacy: declinedApply,
          user_id: carol,
          status: 'declined',
          reason: '',
          handled_at: handledAt
        })
      ])
      expect(await feedbacks()).toEqual([
        {
          legacy: newFormat,
          user_id: alice,
          patch_id: game.id,
          status: 'open',
          content: newBody,
          handler_reply: '',
          handled_at: null
        },
        {
          legacy: legacyFormat,
          user_id: bob,
          patch_id: game.id,
          status: 'handled',
          content: '解压要密码\n',
          handler_reply: '',
          handled_at: handledAt
        },
        {
          legacy: goneGame,
          user_id: carol,
          patch_id: null,
          status: 'open',
          content: 'carol 对「已删除的游戏」提交了反馈\n\n打不开',
          handler_reply: '',
          handled_at: null
        },
        {
          legacy: emptyLink,
          user_id: dave,
          patch_id: null,
          status: 'open',
          content:
            '用户: dave 对 游戏: 没有链接 提交了一个反馈\n\n反馈内容\n\n缺资源',
          handler_reply: '',
          handled_at: null
        }
      ])

      // 切换窗口: 旧代码处理了 alice 的申请与 dave 的反馈、新写了一条申请与一条反馈。
      // dave 的申请与 carol 的反馈两边都处理了: 新代码在新表里 (通过 / 回复), 旧代码在来源行上
      // (拒绝 / 已处理), 以新表为准
      await client.query(
        `UPDATE user_message SET status = 2, updated = $2 WHERE id = $1`,
        [pendingApply, WINDOW]
      )
      await client.query(
        `UPDATE user_message SET status = 1, updated = $2 WHERE id = $1`,
        [emptyLink, WINDOW]
      )
      const windowApply = await message({
        type: 'apply',
        content: '申请成为创作者',
        status: 0,
        sender: carol,
        recipient: null
      })
      const windowFeedback = await message({
        type: 'feedback',
        content: 'bob 对「搬迁」提交了反馈\n\n窗口里提交的',
        status: 0,
        sender: bob,
        recipient: null,
        link: `/${game.uniqueId}`
      })
      await client.query(
        `UPDATE user_feedback
         SET status = 'handled', handler_reply = '新代码的回复', handler_id = $2, handled_at = $3
         WHERE legacy_message_id = $1`,
        [goneGame, alice, HANDLED]
      )
      await client.query(
        `UPDATE user_message SET status = 1, updated = $2 WHERE id = $1`,
        [goneGame, WINDOW]
      )
      await client.query(
        `UPDATE creator_application
         SET status = 'approved', handler_id = $2, handled_at = $3
         WHERE legacy_message_id = $1`,
        [readApply, alice, HANDLED]
      )
      await client.query(
        `UPDATE user_message SET status = 3, updated = $2 WHERE id = $1`,
        [readApply, WINDOW]
      )

      await client.query(CATCHUP)
      await client.query(CATCHUP)

      const windowAt = WINDOW
      const appsAfter = await applications()
      expect(appsAfter).toHaveLength(5)
      expect(appsAfter[0]).toMatchObject({
        legacy: pendingApply,
        status: 'approved',
        handled_at: windowAt,
        updated: windowAt
      })
      expect(appsAfter[1]).toMatchObject({
        legacy: readApply,
        status: 'approved',
        handler_id: alice,
        handled_at: handledAt
      })
      expect(appsAfter[4]).toMatchObject({
        legacy: windowApply,
        user_id: carol,
        status: 'pending'
      })

      const feedbacksAfter = await feedbacks()
      expect(feedbacksAfter).toHaveLength(5)
      // 新代码处理过的以新表为准
      expect(feedbacksAfter[2]).toMatchObject({
        legacy: goneGame,
        status: 'handled',
        handler_reply: '新代码的回复',
        handled_at: handledAt
      })
      expect(feedbacksAfter[3]).toMatchObject({
        legacy: emptyLink,
        status: 'handled',
        handled_at: windowAt
      })
      expect(feedbacksAfter[4]).toMatchObject({
        legacy: windowFeedback,
        patch_id: game.id,
        status: 'open',
        content: '窗口里提交的'
      })
      // 窗口里什么都没变的照旧
      expect(feedbacksAfter[0]).toMatchObject({
        legacy: newFormat,
        status: 'open'
      })
    } finally {
      await client.query('ROLLBACK')
    }
  })

  it('待处理的申请一个人只搬一条; 重复执行不再取序列号; 0027 只删搬过去的', async () => {
    await client.query('BEGIN')
    try {
      const [erin, frank, gina] = [
        await newUser(),
        await newUser(),
        await newUser()
      ]
      const game = await newPatch(erin)
      const apply = (sender: number, status: number) =>
        message({
          type: 'apply',
          content: '申请成为创作者',
          status,
          sender,
          recipient: null
        })
      const lastValues = async () =>
        one<{ application: string; feedback: string }>(
          `SELECT (SELECT last_value FROM creator_application_id_seq)::text AS application,
                  (SELECT last_value FROM user_feedback_id_seq)::text AS feedback`
        )
      const pendingOf = async (uid: number) =>
        (
          await client.query(
            `SELECT legacy_message_id AS legacy FROM creator_application
             WHERE user_id = $1 AND status = 'pending' ORDER BY id`,
            [uid]
          )
        ).rows

      // 旧代码先查后插, 并发时同一个人会有两条待处理: 只搬最早的那条; 已处理的照搬
      const erinFirst = await apply(erin, 0)
      await apply(erin, 1)
      const erinApproved = await apply(erin, 2)
      await message({
        type: 'feedback',
        content: 'erin 对「搬迁」提交了反馈\n\n正文',
        status: 0,
        sender: erin,
        recipient: null,
        link: `/${game.uniqueId}`
      })

      await client.query(BACKFILL)
      expect(await pendingOf(erin)).toEqual([{ legacy: erinFirst }])
      expect(
        (
          await client.query(
            `SELECT legacy_message_id AS legacy FROM creator_application
             WHERE user_id = $1 AND status = 'approved'`,
            [erin]
          )
        ).rows
      ).toEqual([{ legacy: erinApproved }])

      // 已经搬过的行在 SELECT 里就排除: 重复执行不取序列号, 新行的 id 不跳号
      const afterFirst = await lastValues()
      await client.query(BACKFILL)
      expect(await lastValues()).toEqual(afterFirst)

      // 切换窗口: frank 经旧代码交了一次, 切换之后又经新代码交了一次; gina 只经旧代码交了一次
      await apply(frank, 0)
      const { id: frankNew } = await one<{ id: number }>(
        `INSERT INTO creator_application (user_id, updated) VALUES ($1, now()) RETURNING id`,
        [frank]
      )
      const ginaWindow = await apply(gina, 0)

      await client.query(CATCHUP)
      expect(
        (
          await client.query(
            `SELECT id FROM creator_application WHERE user_id = $1 AND status = 'pending'`,
            [frank]
          )
        ).rows
      ).toEqual([{ id: frankNew }])
      expect(await pendingOf(gina)).toEqual([{ legacy: ginaWindow }])
      expect(await pendingOf(erin)).toEqual([{ legacy: erinFirst }])

      const afterCatchup = await lastValues()
      await client.query(CATCHUP)
      expect(await lastValues()).toEqual(afterCatchup)

      // 0027: 搬过去的与按一人一条没搬的 (frank 窗口里那条) 都删; 没搬过去的 (0026 之后才写的,
      // 正常部署里不会有) 与发给用户的通知留着
      const notice = await message({
        type: 'apply',
        content: '恭喜，您的创作者申请已通过！',
        status: 0,
        sender: null,
        recipient: erin
      })
      const notCopied = await apply(gina, 3)
      await client.query(CLEANUP)
      await client.query(CLEANUP)
      expect(
        (
          await client.query(
            `SELECT id FROM user_message
             WHERE type IN ('apply', 'feedback') ORDER BY id`
          )
        ).rows
      ).toEqual([{ id: notice }, { id: notCopied }])
      // 新表不受影响
      expect(await pendingOf(erin)).toEqual([{ legacy: erinFirst }])
      expect(
        (
          await one<{ n: string }>(
            `SELECT count(*)::text AS n FROM user_feedback`
          )
        ).n
      ).toBe('1')
    } finally {
      await client.query('ROLLBACK')
    }
  })
})
