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
import { or } from '@prisma/orm-postgres/orm-client'
import { kunSql } from '~/prisma/builder'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract,
  statementOf
} from '~/server/db/__tests__/dbContract'
import { kunCount } from '~/server/db/rows'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'
import { KUN_ROLE } from '~/constants/role'

// 账号删除在真实 PostgreSQL 上的行为 (运行方式见 server/db/__tests__/dbContract.ts)。
// 收尾的完备性论证 (user 行 FOR UPDATE 挡住一切引用它的插入) 与级联 / 置空 / 触发器的实际
// 效果, mock 都测不出来。库外副作用 (Redis、搜索引擎、S3) 换成假实现, 出箱入队照常写库

const redis = await vi.hoisted(async () =>
  (await import('~/server/auth/__tests__/_redisFake')).createRedisFake()
)

vi.mock('~/lib/redis', () => redis.module)
// 没有搜索引擎: 提交后的入队与即时消费都跳过, 事务内的 search_outbox 入队照常写库
vi.mock('~/lib/meilisearch', () => ({ getMeiliClient: () => null }))
vi.mock('~/lib/s3', () => ({
  deleteFileFromS3: vi.fn(),
  copyObject: vi.fn(),
  uploadImageToS3: vi.fn()
}))
// 出箱的即时消费会把这里要断言的出箱行删掉, 只留入队
vi.mock('~/server/storage/s3Outbox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/server/storage/s3Outbox')>()),
  kickS3DeletionDrain: vi.fn()
}))

const INSERT_RESOURCE = `
  INSERT INTO game_resource (section, user_id, game_id, updated)
  VALUES ('patch', $1, $2, now())
  RETURNING id`

describe.skipIf(!dbContractUrl)('account deletion on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let account: typeof import('~/server/account/deleteAccount')
  let counts: typeof import('~/server/account/purgeCounts')
  let userIds: number[] = []
  let gameIds: number[] = []
  let s3Keys: string[] = []
  let baseline = { adminLog: 0, tag: 0, company: 0, blacklist: 0 }

  const maxId = async (table: string) => {
    const [row] = await prisma.query(
      statementOf(`SELECT max(id) AS max FROM ${table}`)
        .returnsRow({ max: { codecId: 'pg/int4@1', nullable: true } })
        .build()
    )
    return row.max ?? 0
  }

  beforeAll(async () => {
    prisma = await openDbContract()
    account = await import('~/server/account/deleteAccount')
    counts = await import('~/server/account/purgeCounts')
    baseline = {
      adminLog: await maxId('admin_log'),
      tag: await maxId('game_tag'),
      company: await maxId('game_company'),
      blacklist: await maxId('moderation_blacklist')
    }
  })

  afterEach(async () => {
    // 置空归属的行不随 user 级联, 按本文件建行之前的最大 id 清
    await prisma.orm.public.admin_log
      .where((log) => log.id.gt(baseline.adminLog))
      .deleteAndCount()
    await prisma.orm.public.game_tag
      .where((tag) => tag.id.gt(baseline.tag))
      .deleteAndCount()
    await prisma.orm.public.game_company
      .where((company) => company.id.gt(baseline.company))
      .deleteAndCount()
    await prisma.orm.public.moderation_blacklist
      .where((rule) => rule.id.gt(baseline.blacklist))
      .deleteAndCount()
    await prisma.orm.public.user
      .where((user) => user.id.in(userIds))
      .deleteAndCount()
    await prisma.orm.public.search_outbox
      .where((entry) => entry.game_id.in(gameIds))
      .deleteAndCount()
    await prisma.orm.public.s3_deletion_outbox
      .where((entry) => entry.s3_key.in(s3Keys))
      .deleteAndCount()
    userIds = []
    gameIds = []
    s3Keys = []
    redis.reset()
  })

  afterAll(async () => {
    await closeDbContract()
  })

  const newUser = async (role: number = KUN_ROLE.USER) => {
    const user = await prisma.orm.public.user
      .select('id', 'name', 'status')
      .create({
        name: randomUUID().slice(0, 17),
        email: `${randomUUID()}@example.com`,
        password: 'x',
        role
      })
    userIds.push(user.id)
    return user
  }

  const newGame = async (userId: number) => {
    const game = await prisma.orm.public.game.create({
      unique_id: randomUUID().slice(0, 8),
      name: 'account deletion contract',
      user_id: userId
    })
    gameIds.push(game.id)
    return game
  }

  // 公开资源; 给了 withS3 就带一条 s3 链接, 返回它的 s3_key
  const newResource = async (
    userId: number,
    gameId: number,
    withS3: boolean
  ) => {
    const s3Key = `patch/${gameId}/resource/${randomUUID()}/file.zip`
    const resource = await prisma.orm.public.game_resource.create({
      section: 'patch',
      user_id: userId,
      game_id: gameId,
      links: withS3
        ? (link) =>
            link.create([
              {
                storage: 's3',
                s3_key: s3Key,
                content: `https://cloud.example.test/${s3Key}`
              }
            ])
        : undefined
    })
    if (withS3) {
      s3Keys.push(s3Key)
    }
    return { resource, s3Key }
  }

  const newComment = (userId: number, gameId: number, parentId?: number) =>
    prisma.orm.public.game_comment.create({
      content: 'c',
      user_id: userId,
      game_id: gameId,
      parent_id: parentId ?? null
    })

  const newRating = (userId: number, gameId: number) =>
    prisma.orm.public.game_rating.create({
      recommend: 'yes',
      overall: 8,
      user_id: userId,
      game_id: gameId
    })

  // 目标用户 T、他人 O、执行删除的超级管理员 A。T 建档 P1, O 建档 P2
  const buildFixture = async () => {
    const admin = await newUser(KUN_ROLE.SUPER_ADMIN)
    const other = await newUser()
    const target = await newUser()
    const p1 = await newGame(target.id)
    const p2 = await newGame(other.id)

    // P1 下他人的内容: 随 P1 一起删
    const otherOnP1 = {
      resource: await newResource(other.id, p1.id, true),
      comment: await newComment(other.id, p1.id),
      rating: await newRating(other.id, p1.id)
    }

    // T 挂在 P2 下的内容, 以及他点赞过的 O 的资源与评论
    const targetOnP2 = {
      resource: await newResource(target.id, p2.id, true),
      comment: await newComment(target.id, p2.id),
      rating: await newRating(target.id, p2.id)
    }
    const otherReply = await newComment(other.id, p2.id, targetOnP2.comment.id)
    const otherResourceOnP2 = await newResource(other.id, p2.id, false)
    const otherCommentOnP2 = await newComment(other.id, p2.id)
    await prisma.orm.public.user_game_resource_like_relation.create({
      user_id: target.id,
      resource_id: otherResourceOnP2.resource.id
    })
    await prisma.orm.public.user_game_comment_like_relation.create({
      user_id: target.id,
      comment_id: otherCommentOnP2.id
    })
    await prisma.orm.public.user_game_favorite_folder.create({
      name: 'fav',
      user_id: target.id,
      game: (favorite) => favorite.create([{ game_id: p2.id }])
    })
    await prisma.orm.public.user_follow_relation.createAndCount([
      { follower_id: target.id, following_id: other.id },
      { follower_id: other.id, following_id: target.id }
    ])
    await prisma.orm.public.user_message.create({
      type: 'follow',
      content: 'm',
      sender_id: target.id,
      recipient_id: other.id
    })

    // T 建的共享词条与他写的审计、黑名单: 删号后保留, 归属置空
    const authored = {
      tag: await prisma.orm.public.game_tag.create({
        name: `tag-${randomUUID()}`,
        user_id: target.id,
        game_relation: (link) => link.create([{ game_id: p2.id }])
      }),
      company: await prisma.orm.public.game_company.create({
        name: `company-${randomUUID()}`,
        user_id: target.id,
        game_relations: (link) => link.create([{ game_id: p2.id }])
      }),
      blacklist: await prisma.orm.public.moderation_blacklist.create({
        pattern: `p-${randomUUID()}`,
        user_id: target.id
      }),
      adminLog: await prisma.orm.public.admin_log.create({
        type: 'update',
        content: 'by target',
        user_id: target.id
      })
    }

    const actor = kunTestActor({
      uid: admin.id,
      role: KUN_ROLE.SUPER_ADMIN,
      name: admin.name
    })
    const avatarKeys = [
      `user/avatar/user_${target.id}/avatar.avif`,
      `user/avatar/user_${target.id}/avatar-mini.avif`
    ]
    s3Keys.push(...avatarKeys)

    return {
      admin,
      other,
      target,
      p1,
      p2,
      otherOnP1,
      targetOnP2,
      otherReply,
      otherResourceOnP2,
      otherCommentOnP2,
      authored,
      actor,
      avatarKeys
    }
  }

  describe('收尾的锁契约', () => {
    const connect = async () => {
      const client = new pg.Client({ connectionString: dbContractUrl })
      await client.connect()
      return client
    }

    it('持有 user 行 FOR UPDATE 期间, 引用该用户的插入拿不到外键锁', async () => {
      const target = await newUser()
      const owner = await newUser()
      const game = await newGame(owner.id)
      const a = await connect()
      const b = await connect()
      try {
        await a.query('BEGIN')
        await a.query('SELECT id FROM "user" WHERE id = $1 FOR UPDATE', [
          target.id
        ])

        await b.query('BEGIN')
        await b.query("SET LOCAL lock_timeout = '300ms'")
        const blocked = await b
          .query(INSERT_RESOURCE, [target.id, game.id])
          .then(
            () => null,
            (error: { code?: string }) => error
          )
        expect(blocked?.code).toBe('55P03')
        await b.query('ROLLBACK')

        // 锁一放, 同一条插入照常成功: 挡住它的是锁, 不是别的约束
        await a.query('ROLLBACK')
        const inserted = await b.query(INSERT_RESOURCE, [target.id, game.id])
        expect(inserted.rows).toHaveLength(1)
      } finally {
        await a.end()
        await b.end()
      }
    })

    it('持锁一方删掉 user 行并提交, 排队中的插入以外键错误失败', async () => {
      const target = await newUser()
      const owner = await newUser()
      const game = await newGame(owner.id)
      const a = await connect()
      const b = await connect()
      try {
        await a.query('BEGIN')
        await a.query('SELECT id FROM "user" WHERE id = $1 FOR UPDATE', [
          target.id
        ])

        const {
          rows: [{ pid }]
        } = await b.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
        const pending = b.query(INSERT_RESOURCE, [target.id, game.id]).then(
          () => null,
          (error: { code?: string; constraint?: string }) => error
        )

        // 等 B 确实排在 user 行的锁上, 再提交删除
        for (let i = 0; ; i++) {
          const [activity] = await prisma.query(
            kunSql`SELECT wait_event_type FROM pg_stat_activity WHERE pid = ${pid}`
              .returnsRow({
                wait_event_type: { codecId: 'pg/text@1', nullable: true }
              })
              .build()
          )
          if (activity?.wait_event_type === 'Lock') {
            break
          }
          if (i > 100) {
            throw new Error('插入方没有进入锁等待')
          }
          await new Promise((resolve) => setTimeout(resolve, 20))
        }

        await a.query('DELETE FROM "user" WHERE id = $1', [target.id])
        await a.query('COMMIT')

        const failed = await pending
        expect(failed?.code).toBe('23503')
        expect(failed?.constraint).toBe('game_resource_user_id_fkey')
        expect(
          await kunCount(
            prisma.orm.public.game_resource.where({ user_id: target.id })
          )
        ).toBe(0)
      } finally {
        await a.end()
        await b.end()
      }
    })
  })

  it('端到端: 清除、级联、置空与出箱都落在库里', async () => {
    const f = await buildFixture()
    expect(
      (await prisma.orm.public.game.where({ id: f.p2.id }).firstOrThrow())
        .favorite_count
    ).toBe(1)

    const result = await account.deleteAccount(f.target.id, f.actor)

    expect(result).toEqual({ done: true })
    expect(
      await prisma.orm.public.user
        .where({ id: f.target.id })
        .select('id')
        .first()
    ).toBe(null)

    // 建档的游戏连同他人挂在下面的内容一起删
    expect(await prisma.orm.public.game.where({ id: f.p1.id }).first()).toBe(
      null
    )
    expect(
      await prisma.orm.public.game_resource
        .where({ id: f.otherOnP1.resource.resource.id })
        .first()
    ).toBe(null)
    expect(
      await prisma.orm.public.game_comment
        .where({ id: f.otherOnP1.comment.id })
        .first()
    ).toBe(null)
    expect(
      await prisma.orm.public.game_rating
        .where({ id: f.otherOnP1.rating.id })
        .first()
    ).toBe(null)

    // 他人游戏上的本人内容删掉 (评论连同他人的回复), 他人的内容留着
    const p2 = await prisma.orm.public.game
      .where({ id: f.p2.id })
      .firstOrThrow()
    expect(
      await prisma.orm.public.game_resource
        .where({ id: f.targetOnP2.resource.resource.id })
        .first()
    ).toBe(null)
    expect(
      await prisma.orm.public.game_comment
        .where((comment) =>
          comment.id.in([f.targetOnP2.comment.id, f.otherReply.id])
        )
        .all()
    ).toEqual([])
    expect(
      await prisma.orm.public.game_rating
        .where({ id: f.targetOnP2.rating.id })
        .first()
    ).toBe(null)
    expect(
      await prisma.orm.public.game_resource
        .where({ id: f.otherResourceOnP2.resource.id })
        .first()
    ).not.toBe(null)
    expect(
      await prisma.orm.public.game_comment
        .where({ id: f.otherCommentOnP2.id })
        .first()
    ).not.toBe(null)
    // 收藏夹两级级联经触发器递减收藏数; 评价统计按剩下的公开评价重算
    expect(p2.favorite_count).toBe(0)
    expect(
      (
        await prisma.orm.public.game_rating_stat
          .where({ game_id: f.p2.id })
          .first()
      )?.count ?? 0
    ).toBe(0)

    // cascade 类随 user 行由库删掉
    expect(
      await kunCount(
        prisma.orm.public.user_follow_relation.where((follow) =>
          or(
            follow.follower_id.eq(f.target.id),
            follow.following_id.eq(f.target.id)
          )
        )
      )
    ).toBe(0)
    expect(
      await kunCount(
        prisma.orm.public.user_message.where({ sender_id: f.target.id })
      )
    ).toBe(0)
    expect(
      await kunCount(
        prisma.orm.public.user_game_favorite_folder.where({
          user_id: f.target.id
        })
      )
    ).toBe(0)

    // set-null 类: 行保留, 归属置空; 标签与会社仍挂在 P2 上
    const tag = await prisma.orm.public.game_tag
      .where({ id: f.authored.tag.id })
      .include('game_relation')
      .firstOrThrow()
    expect(tag.user_id).toBe(null)
    expect(tag.game_relation.map((relation) => relation.game_id)).toEqual([
      f.p2.id
    ])
    const company = await prisma.orm.public.game_company
      .where({ id: f.authored.company.id })
      .include('game_relations')
      .firstOrThrow()
    expect(company.user_id).toBe(null)
    expect(company.game_relations).toHaveLength(1)
    expect(
      (
        await prisma.orm.public.moderation_blacklist
          .where({ id: f.authored.blacklist.id })
          .firstOrThrow()
      ).user_id
    ).toBe(null)
    expect(
      (
        await prisma.orm.public.admin_log
          .where({ id: f.authored.adminLog.id })
          .firstOrThrow()
      ).user_id
    ).toBe(null)

    // 两个正式头像 key 与被删资源的 s3 对象都进了删除出箱
    const outbox = await prisma.orm.public.s3_deletion_outbox
      .where((entry) => entry.s3_key.in(s3Keys))
      .select('s3_key')
      .all()
    expect(outbox.map((row) => row.s3_key).sort()).toEqual(
      [
        ...f.avatarKeys,
        f.otherOnP1.resource.s3Key,
        f.targetOnP2.resource.s3Key
      ].sort()
    )

    // 审计: 开始与收尾各一条, 都记在执行删除的管理员名下
    const logs = await prisma.orm.public.admin_log
      .where({ user_id: f.admin.id })
      .select('content')
      .orderBy((log) => log.id.asc())
      .all()
    expect(logs[0].content).toContain('开始删除一个用户')
    expect(logs.at(-1)?.content).toContain('删除了一个用户')

    // 他人账号不受影响
    const other = await prisma.orm.public.user
      .where({ id: f.other.id })
      .select('status')
      .firstOrThrow()
    expect(other.status).toBe(f.other.status)
  })

  it('预览的连带计数等于删号实际带走的别人的内容', async () => {
    const f = await buildFixture()
    const third = await newUser()
    // 夹具里已有: O 在 P1 下的资源 / 评论 / 评价各一条, O 对 T 在 P2 下那条评论的回复。
    // 再补上其余的来源与互相重叠的行:
    // 别人收藏了 P1 (两人各一次); T 自己也收藏了 P1, 不算别人的
    for (const user of [f.other, third]) {
      await prisma.orm.public.user_game_favorite_folder.create({
        name: 'fav',
        user_id: user.id,
        game: (favorite) => favorite.create([{ game_id: f.p1.id }])
      })
    }
    const ownFolder = await prisma.orm.public.user_game_favorite_folder
      .where({ user_id: f.target.id })
      .firstOrThrow()
    await prisma.orm.public.user_game_favorite_folder_relation.create({
      folder_id: ownFolder.id,
      game_id: f.p1.id
    })
    // T 挂在 P2 下的资源, 下面有别人的评论与对它的回复
    const targetResourceId = f.targetOnP2.resource.resource.id
    const resourceComment = await prisma.orm.public.game_comment.create({
      content: 'c',
      user_id: f.other.id,
      game_id: f.p2.id,
      resource_id: targetResourceId
    })
    await prisma.orm.public.game_comment.create({
      content: 'c',
      user_id: third.id,
      game_id: f.p2.id,
      resource_id: targetResourceId,
      parent_id: resourceComment.id
    })
    // 回复的回复: 与 T 的评论隔着 O 的那条回复
    await newComment(third.id, f.p2.id, f.otherReply.id)
    // 重叠: P1 下 O 的评论下面有 T 的回复, 再下面是别人的回复 (既在 T 的游戏下, 又在 T 的
    // 评论的子树里, 只数一次)
    const targetReplyOnP1 = await newComment(
      f.target.id,
      f.p1.id,
      f.otherOnP1.comment.id
    )
    await newComment(third.id, f.p1.id, targetReplyOnP1.id)

    const others = [f.other.id, third.id]
    const countOthers = async () => ({
      resource: await kunCount(
        prisma.orm.public.game_resource.where((row) => row.user_id.in(others))
      ),
      comment: await kunCount(
        prisma.orm.public.game_comment.where((row) => row.user_id.in(others))
      ),
      rating: await kunCount(
        prisma.orm.public.game_rating.where((row) => row.user_id.in(others))
      ),
      favorite: await kunCount(
        prisma.orm.public.user_game_favorite_folder_relation.where((favorite) =>
          favorite.folder.some((folder) => folder.user_id.in(others))
        )
      )
    })
    const before = await countOthers()

    const preview = await counts.previewAccountDeletion(f.target.id)
    expect(preview).toEqual({
      remaining: {
        'game.user_id': 1,
        'game_resource.user_id': 1,
        'game_comment.user_id': 2,
        'game_rating.user_id': 1
      },
      collateral: { resource: 1, comment: 6, rating: 1, favorite: 2 }
    })

    expect(await account.deleteAccount(f.target.id, f.actor)).toEqual({
      done: true
    })

    const after = await countOthers()
    expect({
      resource: before.resource - after.resource,
      comment: before.comment - after.comment,
      rating: before.rating - after.rating,
      favorite: before.favorite - after.favorite
    }).toEqual(typeof preview === 'string' ? preview : preview.collateral)
    // 别人挂在别人游戏下、与 T 无关的内容留着 (上面的差不是「全没了」)
    expect(after.resource).toBe(1)
    expect(after.comment).toBe(1)
    // 名下什么都没有的人: 一行全 0, 不是没有行
    expect(await counts.previewAccountDeletion(f.admin.id)).toEqual({
      remaining: {},
      collateral: { resource: 0, comment: 0, rating: 0, favorite: 0 }
    })
  })

  it('预算用尽: 先封禁、内容原样留着, 再请求一次续删完成', async () => {
    const f = await buildFixture()
    const remaining = {
      'game.user_id': 1,
      'game_resource.user_id': 1,
      'game_comment.user_id': 1,
      'game_rating.user_id': 1
    }

    // 删除之前给管理员确认的计数: 只读, 账号没被封禁; 名下的数与下面没清完时报告的是同一份。
    // 连带的是 O 在 P1 下的资源 / 评论 / 评价, 与 O 对 T 那条评论的回复
    expect(await counts.previewAccountDeletion(f.target.id)).toEqual({
      remaining,
      collateral: { resource: 1, comment: 2, rating: 1, favorite: 0 }
    })
    expect(
      (
        await prisma.orm.public.user
          .where({ id: f.target.id })
          .select('status')
          .firstOrThrow()
      ).status
    ).toBe(0)

    const first = await account.deleteAccount(f.target.id, f.actor, {
      budgetMs: 0
    })

    expect(first).toEqual({ done: false, remaining })
    const banned = await prisma.orm.public.user
      .where({ id: f.target.id })
      .select('status')
      .firstOrThrow()
    expect(banned.status).toBe(2)
    expect(
      await prisma.orm.public.game.where({ id: f.p1.id }).first()
    ).not.toBe(null)
    expect(
      await prisma.orm.public.game_comment
        .where({ id: f.targetOnP2.comment.id })
        .first()
    ).not.toBe(null)

    const second = await account.deleteAccount(f.target.id, f.actor)

    expect(second).toEqual({ done: true })
    expect(
      await prisma.orm.public.user
        .where({ id: f.target.id })
        .select('id')
        .first()
    ).toBe(null)
    expect(await prisma.orm.public.game.where({ id: f.p1.id }).first()).toBe(
      null
    )
  })
})
