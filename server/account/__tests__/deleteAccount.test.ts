import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 删号的编排: 封禁先行 → 逐类调现成删除服务 → user 行锁下复核为 0 才删 user 行。各删除服务
// 自己的行为由它们的测试覆盖, 这里把它们换成对一份内存状态的增删, 只看编排; 外键与锁在真库上
// 的语义见 deleteAccount.db.test.ts

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)

const mocks = vi.hoisted(() => ({
  applyKunCredentialChange: vi.fn(),
  finishKunSecurityEvent: vi.fn(),
  deletePatchById: vi.fn(),
  deleteResource: vi.fn(),
  deleteComment: vi.fn(),
  deleteRating: vi.fn(),
  enqueueS3Deletion: vi.fn(),
  kickS3DeletionDrain: vi.fn(),
  invalidatePatchResourceDetailCache: vi.fn(),
  invalidateResourceListCache: vi.fn(),
  invalidatePatchCommentCache: vi.fn(),
  invalidatePatchContentCacheByPatchId: vi.fn()
}))

vi.mock('~/prisma/index', () => rec.module)
vi.mock('~/server/auth/securityEvents', () => ({
  applyKunCredentialChange: mocks.applyKunCredentialChange,
  finishKunSecurityEvent: mocks.finishKunSecurityEvent
}))
vi.mock('~/server/patch/delete', () => ({
  deletePatchById: mocks.deletePatchById
}))
vi.mock('~/server/admin/resource/delete', () => ({
  deleteResource: mocks.deleteResource
}))
vi.mock('~/server/admin/comment/delete', () => ({
  deleteComment: mocks.deleteComment
}))
vi.mock('~/server/admin/rating/delete', () => ({
  deleteRating: mocks.deleteRating
}))
vi.mock('~/server/storage/s3Outbox', () => ({
  enqueueS3Deletion: mocks.enqueueS3Deletion,
  kickS3DeletionDrain: mocks.kickS3DeletionDrain
}))
vi.mock('~/server/patch/resource/cache', () => ({
  invalidatePatchResourceDetailCache: mocks.invalidatePatchResourceDetailCache
}))
vi.mock('~/server/resource/cache', () => ({
  invalidateResourceListCache: mocks.invalidateResourceListCache
}))
vi.mock('~/server/patch/comment/cache', () => ({
  invalidatePatchCommentCache: mocks.invalidatePatchCommentCache
}))
vi.mock('~/server/patch/cache', () => ({
  invalidatePatchContentCacheByPatchId:
    mocks.invalidatePatchContentCacheByPatchId
}))

import { deleteAccount } from '~/server/account/deleteAccount'
import { previewAccountDeletion } from '~/server/account/purgeCounts'
import { ACCOUNT_PURGERS, ACCOUNT_PURGE_ORDER } from '~/server/account/purgers'
import { USER_REFERENCES } from '~/server/account/userReferences'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'
import { KUN_ROLE } from '~/constants/role'
import { Prisma } from '~/prisma/generated/prisma/client'

const TARGET = 7
const admin = kunTestActor({
  uid: 1,
  role: KUN_ROLE.SUPER_ADMIN,
  name: 'Admin'
})
const snapshot = {
  id: TARGET,
  name: 'target',
  email: 't@example.com',
  role: 1,
  status: 0
}

type Table = 'patch' | 'patch_resource' | 'patch_comment' | 'patch_rating'

// 库里指向被删用户的 purge 类行
let rows: Record<Table, number[]>
// 跨事务与服务调用的先后顺序
let events: string[]
// 每次收尾取 user 行锁时调用, 用来模拟「等锁期间在途请求刚提交了新内容」
let onUserLocked: () => void
let likedResourcePatches: number[]
let likedCommentPatches: number[]
let favoritePatches: number[]
let avatarTasks: Array<{ content_type: string; payload: unknown }>
// 预览的连带计数 (一条原生 SQL 的结果; SQL 本身在真库上的行为见 deleteAccount.db.test.ts)
let collateral: Record<'resource' | 'comment' | 'rating' | 'favorite', number>

const range = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => from + index)

const remove = (table: Table, ids: number[]) => {
  rows[table] = rows[table].filter((id) => !ids.includes(id))
}

const configureReads = () => {
  rec.on('user.findUnique', snapshot)
  for (const table of [
    'patch',
    'patch_resource',
    'patch_comment',
    'patch_rating'
  ] as const) {
    rec.on(`${table}.count`, () => rows[table].length)
  }
  rec.on('patch.findMany', ({ take }: { take: number }) =>
    rows.patch.slice(0, take).map((id) => ({ id }))
  )
  // 清除器取批 (where.user_id) 与收尾收集点赞投影 (where.like_by) 共用这两个方法
  rec.on(
    'patch_resource.findMany',
    ({ where, take }: { where: { like_by?: unknown }; take: number }) =>
      where.like_by
        ? likedResourcePatches.map((patch_id) => ({ patch_id }))
        : rows.patch_resource.slice(0, take).map((id) => ({ id }))
  )
  rec.on(
    'patch_comment.findMany',
    ({ where, take }: { where: { like_by?: unknown }; take: number }) =>
      where.like_by
        ? likedCommentPatches.map((patch_id) => ({ patch_id }))
        : rows.patch_comment.slice(0, take).map((id) => ({ id }))
  )
  rec.on('patch_rating.findMany', ({ take }: { take: number }) =>
    rows.patch_rating.slice(0, take).map((id) => ({ id }))
  )
  rec.on('user_patch_favorite_folder_relation.findMany', () =>
    favoritePatches.map((patch_id) => ({ patch_id }))
  )
  rec.on('moderation_task.findMany', () => avatarTasks)
  rec.onRaw(/WITH RECURSIVE owned_patch/, () => [collateral])
  rec.onRaw(/FROM "user" WHERE id = \? FOR UPDATE/, () => {
    events.push('finalize:lock')
    onUserLocked()
    return [{ id: TARGET }]
  })
}

const finalizeAttempts = () =>
  rec.attempts.filter((attempt) =>
    attempt.statements.some((s) => s.label.includes('FOR UPDATE'))
  )

const labelsOf = (attempt: (typeof rec.attempts)[number]) =>
  attempt.statements.map((s) => s.label)

beforeEach(() => {
  vi.resetAllMocks()
  rec.reset()
  rows = { patch: [], patch_resource: [], patch_comment: [], patch_rating: [] }
  events = []
  onUserLocked = () => {}
  likedResourcePatches = []
  likedCommentPatches = []
  favoritePatches = []
  avatarTasks = []
  collateral = { resource: 0, comment: 0, rating: 0, favorite: 0 }
  configureReads()

  mocks.applyKunCredentialChange.mockImplementation(async () => {
    events.push('ban')
    return { count: 1, stamp: null }
  })
  mocks.finishKunSecurityEvent.mockImplementation(async (_uid, event) => {
    events.push(`session:${event}`)
    return { revokedOthers: 0 }
  })
  mocks.deletePatchById.mockImplementation(async ({ patchId }) => {
    events.push(`patch:${patchId}`)
    remove('patch', [patchId])
    return {}
  })
  mocks.deleteResource.mockImplementation(async ({ resourceIds }) => {
    events.push(`resource:${resourceIds.length}`)
    remove('patch_resource', resourceIds)
    return { count: resourceIds.length }
  })
  mocks.deleteComment.mockImplementation(async ({ commentIds }) => {
    events.push(`comment:${commentIds.length}`)
    remove('patch_comment', commentIds)
    return { deletedIds: commentIds }
  })
  mocks.deleteRating.mockImplementation(async ({ ratingIds }) => {
    events.push(`rating:${ratingIds.length}`)
    remove('patch_rating', ratingIds)
    return {}
  })
  mocks.enqueueS3Deletion.mockImplementation(async () => {
    events.push('finalize:enqueueAvatar')
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('deleteAccount', () => {
  it('找不到用户、删除自己: 什么都不做', async () => {
    rec.on('user.findUnique', null)
    expect(await deleteAccount(TARGET, admin)).toBe('未找到用户')

    rec.on('user.findUnique', { ...snapshot, id: admin.uid })
    expect(await deleteAccount(admin.uid, admin)).toBe('请勿删除自己')

    expect(rec.attempts).toHaveLength(0)
    expect(mocks.applyKunCredentialChange).not.toHaveBeenCalled()
  })

  it('封禁先行: status=2 与开始日志同一事务, 删光会话之后才清第一批', async () => {
    rows.patch = [11]
    rows.patch_comment = [21]

    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })

    expect(mocks.applyKunCredentialChange).toHaveBeenCalledWith(
      expect.anything(),
      { uid: TARGET, event: 'account-deletion-started', data: { status: 2 } }
    )
    const [ban] = rec.attempts
    expect(labelsOf(ban)).toEqual(['admin_log.create'])
    expect(ban.statements[0].args).toEqual({
      data: {
        type: 'delete',
        user_id: admin.uid,
        actor_name: admin.name,
        content: `管理员 Admin 开始删除一个用户 (先封禁, 再分批清除其内容)\n\n${JSON.stringify(snapshot)}`
      }
    })
    expect(
      (ban.statements[0].args as { data: { content: string } }).data.content
    ).toContain(JSON.stringify(snapshot))
    expect(events.slice(0, 3)).toEqual([
      'ban',
      'session:account-deletion-started',
      'patch:11'
    ])
  })

  it('封禁没写成 (用户刚被别人删掉): 不清除', async () => {
    rows.patch = [11]
    mocks.applyKunCredentialChange.mockResolvedValue({ count: 0, stamp: null })

    expect(await deleteAccount(TARGET, admin)).toBe('未找到用户')
    expect(mocks.finishKunSecurityEvent).not.toHaveBeenCalled()
    expect(mocks.deletePatchById).not.toHaveBeenCalled()
  })

  it('删会话失败: 照常往外抛, 不开始清除', async () => {
    rows.patch = [11]
    mocks.finishKunSecurityEvent.mockRejectedValue(new Error('redis down'))

    await expect(deleteAccount(TARGET, admin)).rejects.toThrow('redis down')
    expect(mocks.deletePatchById).not.toHaveBeenCalled()
  })

  it('按 游戏 → 资源 → 评论 → 评价 的顺序清除, 游戏每批 10 个、其余每批 100 条', async () => {
    rows.patch = range(1, 25)
    rows.patch_resource = range(1000, 250)
    rows.patch_comment = range(2000, 150)
    rows.patch_rating = range(3000, 5)

    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })

    expect(mocks.deletePatchById).toHaveBeenCalledTimes(25)
    expect(
      rec.outside
        .filter((statement) => statement.label === 'patch.findMany')
        .map((statement) => (statement.args as { take: number }).take)
    ).toEqual([10, 10, 10, 10])
    expect(
      mocks.deleteResource.mock.calls.map(([input]) => input.resourceIds)
    ).toEqual([range(1000, 100), range(1100, 100), range(1200, 50)])
    expect(
      mocks.deleteComment.mock.calls.map(([input]) => input.commentIds.length)
    ).toEqual([100, 50])
    expect(mocks.deleteRating.mock.calls).toEqual([
      [{ ratingIds: range(3000, 5) }, admin]
    ])
    // 后台删除服务以操作者身份写各自的审计日志
    expect(mocks.deleteResource.mock.calls[0][1]).toBe(admin)
    // 删号不收回发布奖励: 清除器调用的服务都不碰 user 行
    expect(
      mocks.deleteResource.mock.calls.map(([, , options]) => options)
    ).toEqual(Array(3).fill({ refundPublishReward: false }))
    const steps = events.filter((e) =>
      /^(patch|resource|comment|rating):/.test(e)
    )
    expect(steps.findIndex((e) => e.startsWith('resource:'))).toBe(25)
    expect(steps.at(-1)).toBe('rating:5')
    expect(events.indexOf('finalize:lock')).toBeGreaterThan(
      events.indexOf('rating:5')
    )
  })

  it('清除期间冒出新行 (在途请求刚提交): 继续取下一批, 不当作没有进展', async () => {
    rows.patch_resource = [1, 2]
    mocks.deleteResource.mockImplementationOnce(async ({ resourceIds }) => {
      remove('patch_resource', resourceIds)
      rows.patch_resource.push(99)
      return { count: resourceIds.length }
    })

    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })
    expect(
      mocks.deleteResource.mock.calls.map(([input]) => input.resourceIds)
    ).toEqual([[1, 2], [99]])
  })

  it('服务返回字符串 (这批已被并发删掉): 重查而不报错', async () => {
    rows.patch_comment = [5, 6]
    mocks.deleteComment.mockImplementationOnce(async ({ commentIds }) => {
      remove('patch_comment', commentIds)
      return '未找到对应的评论'
    })

    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })
    expect(mocks.deleteComment).toHaveBeenCalledTimes(1)
  })

  it('连着两批 id 完全相同 (服务没删也没报错): 抛错, 不删 user 行', async () => {
    rows.patch_rating = [8, 9]
    mocks.deleteRating.mockResolvedValue({})

    await expect(deleteAccount(TARGET, admin)).rejects.toThrow(
      'patch_rating.user_id 的清除没有进展: 8, 9'
    )
    expect(mocks.deleteRating).toHaveBeenCalledTimes(2)
    expect(finalizeAttempts()).toHaveLength(0)
  })

  it('超出预算: 返回 done:false 与各类剩余数, 不进收尾; 账号已封禁', async () => {
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    rows.patch = range(1, 30)
    rows.patch_resource = [100]
    mocks.deletePatchById.mockImplementation(async ({ patchId }) => {
      remove('patch', [patchId])
      now += 1_000
      return {}
    })

    const result = await deleteAccount(TARGET, admin, { budgetMs: 15_000 })

    // 删游戏在批内也看预算: 第二批删到第 15 个 (累计 15 秒) 就停, 不把一整批删完
    expect(result).toEqual({
      done: false,
      remaining: { 'patch.user_id': 15, 'patch_resource.user_id': 1 }
    })
    expect(mocks.deletePatchById).toHaveBeenCalledTimes(15)
    expect(mocks.deleteResource).not.toHaveBeenCalled()
    expect(finalizeAttempts()).toHaveLength(0)
    expect(mocks.applyKunCredentialChange).toHaveBeenCalledTimes(1)
  })

  it('预算为 0: 只封禁, 一批都不清, 回各类剩余数', async () => {
    rows.patch = [1, 2, 3]

    const result = await deleteAccount(TARGET, admin, { budgetMs: 0 })

    expect(mocks.deletePatchById).toHaveBeenCalledTimes(0)
    expect(result).toEqual({
      done: false,
      remaining: { 'patch.user_id': 3 }
    })
  })

  it('取批之后才越过截止时刻: 这一批仍删掉第一个游戏再停, 不把没清完的游戏当作清完', async () => {
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    rows.patch = [1, 2, 3]
    rec.on('patch.findMany', ({ take }: { take: number }) => {
      now += 30_000
      return rows.patch.slice(0, take).map((id) => ({ id }))
    })

    const result = await deleteAccount(TARGET, admin, { budgetMs: 15_000 })

    expect(mocks.deletePatchById.mock.calls).toEqual([[{ patchId: 1 }, admin]])
    expect(result).toEqual({
      done: false,
      remaining: { 'patch.user_id': 2 }
    })
  })

  it('游戏已被并发的删号请求删掉 (deletePatchById 抛 P2025): 当作已删除, 继续', async () => {
    rows.patch = [1, 2]
    mocks.deletePatchById.mockImplementationOnce(async ({ patchId }) => {
      remove('patch', [patchId])
      throw new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: 'test'
      })
    })

    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })
    expect(mocks.deletePatchById).toHaveBeenCalledTimes(2)
  })

  it('删游戏抛出别的错误: 照常往外抛', async () => {
    rows.patch = [1]
    mocks.deletePatchById.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('timeout', {
        code: 'P2028',
        clientVersion: 'test'
      })
    )

    await expect(deleteAccount(TARGET, admin)).rejects.toThrow('timeout')
    expect(finalizeAttempts()).toHaveLength(0)
  })

  it('收尾在锁下发现残余: 零写入, 回到清除再收尾', async () => {
    let locks = 0
    onUserLocked = () => {
      locks++
      if (locks === 1) {
        rows.patch_comment.push(77)
      }
    }

    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })

    const [first, second] = finalizeAttempts()
    expect(first.committed).toBe(true)
    expect(labelsOf(first)).toEqual([
      expect.stringContaining('FOR UPDATE'),
      'patch.count',
      'patch_resource.count',
      'patch_comment.count',
      'patch_rating.count'
    ])
    expect(mocks.deleteComment).toHaveBeenCalledWith(
      { commentIds: [77] },
      admin
    )
    expect(labelsOf(second)).toContain('user.delete')
    expect(events.filter((e) => e === 'finalize:enqueueAvatar')).toHaveLength(1)
  })

  it('锁下每次都有残余: 来回三轮之后返回 done:false, 始终没删 user 行', async () => {
    let next = 500
    onUserLocked = () => {
      rows.patch_rating.push(next++)
    }

    const result = await deleteAccount(TARGET, admin)

    expect(result).toEqual({
      done: false,
      remaining: { 'patch_rating.user_id': 1 }
    })
    expect(finalizeAttempts()).toHaveLength(3)
    expect(
      rec.attempts.flatMap(labelsOf).filter((label) => label === 'user.delete')
    ).toHaveLength(0)
    expect(mocks.enqueueS3Deletion).not.toHaveBeenCalled()
  })

  it('收尾: 头像两个正式 key 入删除出箱后删 user 行并记日志, 提交后失效级联投影', async () => {
    likedResourcePatches = [3, 4]
    likedCommentPatches = [4]
    favoritePatches = [5]

    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })

    expect(mocks.enqueueS3Deletion).toHaveBeenCalledWith(expect.anything(), [
      `user/avatar/user_${TARGET}/avatar.avif`,
      `user/avatar/user_${TARGET}/avatar-mini.avif`
    ])
    const [finalize] = finalizeAttempts()
    const labels = labelsOf(finalize)
    expect(labels.indexOf('user.delete')).toBeGreaterThan(
      labels.indexOf('user_patch_favorite_folder_relation.findMany')
    )
    expect(labels.slice(-2)).toEqual(['user.delete', 'admin_log.create'])
    expect(rec.argsOf('user.delete')).toEqual([{ where: { id: TARGET } }])
    expect(rec.argsOf('admin_log.create')[0]).toEqual({
      data: {
        type: 'delete',
        user_id: admin.uid,
        actor_name: admin.name,
        content: `管理员 Admin 删除了一个用户\n\n${JSON.stringify(snapshot)}`
      }
    })
    // 投影只算公开的资源 / 评论
    expect(
      rec
        .argsOf('patch_resource.findMany')
        .map((args) => (args as { where: object }).where)
    ).toEqual([{ like_by: { some: { user_id: TARGET } }, status: 0 }])

    expect(
      mocks.invalidatePatchResourceDetailCache.mock.calls.map(([id]) => id)
    ).toEqual([3, 4])
    // 点赞数的变化不失效资源列表 (按点赞数排序的那一类只靠 TTL)
    expect(mocks.invalidateResourceListCache).not.toHaveBeenCalled()
    expect(mocks.invalidatePatchCommentCache.mock.calls).toEqual([[4]])
    expect(mocks.invalidatePatchContentCacheByPatchId).toHaveBeenCalledWith([5])
    expect(mocks.kickS3DeletionDrain).toHaveBeenCalledTimes(1)
    expect(events.at(-1)).toBe('session:account-deleted')
  })

  // 暂存对象只记在任务载荷里, 任务随 user 行级联删除: 收尾在删 user 行之前读出来一并入队。
  // 留档 (moderation/) 永久保留; 载荷里不是本人暂存目录的 key 一律不认
  it('收尾: 头像审核任务载荷里的暂存对象一并入队, 留档与别人的对象不入队', async () => {
    const payload = (nonce: string, uid = TARGET) => ({
      pendingKey: `user/avatar/user_${uid}/pending/${nonce}.avif`,
      pendingMiniKey: `user/avatar/user_${uid}/pending/${nonce}-mini.avif`,
      avatarKey: `user/avatar/user_${TARGET}/avatar.avif`,
      avatarMiniKey: `user/avatar/user_${TARGET}/avatar-mini.avif`,
      avatarLink: 'https://img.example.test/a.avif',
      pendingLink: 'https://img.example.test/p.avif',
      archiveLink: `https://img.example.test/user/avatar/user_${TARGET}/moderation/${nonce}.avif`
    })
    avatarTasks = [
      { content_type: 'avatar', payload: payload('n1') },
      // 不拦截时载荷里的「暂存」就是正式 key, 正式 key 本来就入队
      {
        content_type: 'avatar',
        payload: {
          ...payload('n2'),
          pendingKey: `user/avatar/user_${TARGET}/avatar.avif`,
          pendingMiniKey: `user/avatar/user_${TARGET}/avatar-mini.avif`
        }
      },
      { content_type: 'avatar', payload: payload('n3', 99) },
      { content_type: 'avatar', payload: { unreadable: true } }
    ]

    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })

    expect(rec.argsOf('moderation_task.findMany')).toEqual([
      {
        where: { user_id: TARGET, content_type: 'avatar' },
        select: { content_type: true, payload: true }
      }
    ])
    expect(mocks.enqueueS3Deletion).toHaveBeenCalledTimes(1)
    expect(mocks.enqueueS3Deletion).toHaveBeenCalledWith(expect.anything(), [
      `user/avatar/user_${TARGET}/avatar.avif`,
      `user/avatar/user_${TARGET}/avatar-mini.avif`,
      `user/avatar/user_${TARGET}/pending/n1.avif`,
      `user/avatar/user_${TARGET}/pending/n1-mini.avif`
    ])
    const [finalize] = finalizeAttempts()
    const labels = labelsOf(finalize)
    expect(labels.indexOf('moderation_task.findMany')).toBeLessThan(
      labels.indexOf('user.delete')
    )
  })

  it('没有受影响的投影: 不失效', async () => {
    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })

    expect(mocks.invalidatePatchResourceDetailCache).not.toHaveBeenCalled()
    expect(mocks.invalidateResourceListCache).not.toHaveBeenCalled()
    expect(mocks.invalidatePatchCommentCache).not.toHaveBeenCalled()
    expect(mocks.invalidatePatchContentCacheByPatchId).not.toHaveBeenCalled()
  })

  it('收尾时 user 行已不在 (被并发删掉): 回未找到用户, 不写任何东西', async () => {
    rec.onRaw(/FROM "user" WHERE id = \? FOR UPDATE/, [])

    expect(await deleteAccount(TARGET, admin)).toBe('未找到用户')
    const [finalize] = finalizeAttempts()
    expect(finalize.rolledBack).toBe(true)
    expect(labelsOf(finalize)).toHaveLength(1)
  })

  it('收尾事务默认隔离级别、超时放宽到 60 秒, 死锁回滚时重放', async () => {
    let locks = 0
    onUserLocked = () => {
      locks++
      if (locks === 1) {
        throw Object.assign(new Error('deadlock detected'), { code: 'P2034' })
      }
    }

    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })

    const [deadlocked, replayed] = finalizeAttempts()
    expect(deadlocked.rolledBack).toBe(true)
    expect(replayed.committed).toBe(true)
    expect(replayed.options).toEqual({ timeout: 60_000 })
    expect(labelsOf(replayed)).toContain('user.delete')
  })

  it('三个模块都不出现 isolationLevel', () => {
    for (const file of [
      '../deleteAccount.ts',
      '../purgers.ts',
      '../purgeCounts.ts'
    ]) {
      const source = readFileSync(
        fileURLToPath(new URL(file, import.meta.url)),
        'utf8'
      )
      expect(source).not.toContain('isolationLevel')
    }
  })
})

describe('previewAccountDeletion', () => {
  it('回该用户名下各类待清除内容的行数 (为 0 的类不出现) 与连带计数, 只读: 不封禁、不开事务、不写库', async () => {
    rows.patch = [1, 2]
    rows.patch_comment = range(10, 3)
    collateral = { resource: 4, comment: 9, rating: 0, favorite: 6 }

    expect(await previewAccountDeletion(TARGET)).toEqual({
      remaining: { 'patch.user_id': 2, 'patch_comment.user_id': 3 },
      collateral
    })

    expect(rec.attempts).toHaveLength(0)
    const labels = rec.outside.map((statement) => statement.label)
    expect(labels.slice(0, 5)).toEqual([
      'user.findUnique',
      'patch.count',
      'patch_resource.count',
      'patch_comment.count',
      'patch_rating.count'
    ])
    expect(labels).toHaveLength(6)
    expect(labels[5]).toMatch(/^\$queryRaw: \s*WITH RECURSIVE owned_patch/)
    expect(labels[5]).not.toMatch(/\b(INSERT|UPDATE|DELETE|FOR)\b/)
    // 连带计数的每个占位符都是这个用户
    expect(new Set(rec.outside[5].args as number[])).toEqual(new Set([TARGET]))
    // 名下的数不带别的过滤 (只数公开的、只数某一类): 与收尾复核数的是同一批行
    for (const statement of rec.outside.slice(1, 5)) {
      expect(statement.args).toEqual({ where: { user_id: TARGET } })
    }
    expect(mocks.applyKunCredentialChange).not.toHaveBeenCalled()
    expect(mocks.finishKunSecurityEvent).not.toHaveBeenCalled()
  })

  it('与一批都没清时报告的「还剩」是同一份计数', async () => {
    rows.patch = [1]
    rows.patch_resource = [5, 6]
    rows.patch_rating = [9]

    const remaining = {
      'patch.user_id': 1,
      'patch_resource.user_id': 2,
      'patch_rating.user_id': 1
    }

    expect(await previewAccountDeletion(TARGET)).toEqual({
      remaining,
      collateral
    })
    expect(await deleteAccount(TARGET, admin, { budgetMs: 0 })).toEqual({
      done: false,
      remaining
    })
  })

  it('名下什么都没有: 回空表', async () => {
    expect(await previewAccountDeletion(TARGET)).toEqual({
      remaining: {},
      collateral
    })
  })

  it('找不到用户: 回文案, 不统计', async () => {
    rec.on('user.findUnique', null)

    expect(await previewAccountDeletion(TARGET)).toBe('未找到用户')
    expect(rec.outside.map((statement) => statement.label)).toEqual([
      'user.findUnique'
    ])
  })
})

describe('ACCOUNT_PURGERS', () => {
  it('清除顺序恰好覆盖语义表里全部 purge 类引用', () => {
    const purged = Object.entries(USER_REFERENCES)
      .filter(([, action]) => action === 'purge')
      .map(([ref]) => ref)
      .sort()
    expect([...ACCOUNT_PURGE_ORDER].sort()).toEqual(purged)
    expect(Object.keys(ACCOUNT_PURGERS).sort()).toEqual(purged)
  })

  // 清除器在 purgers.ts、计数在 purgeCounts.ts, 类型只保证两边都写了这一类, 不保证数的与删的是
  // 同一批行: 清除器取得比计数窄, 收尾的复核永远不为 0, 删号永远 done: false
  it('每一类清除器取批的条件与计数的条件相同', async () => {
    rows = {
      patch: [1],
      patch_resource: [2],
      patch_comment: [3],
      patch_rating: [4]
    }

    expect(await deleteAccount(TARGET, admin)).toEqual({ done: true })

    const statements = [
      ...rec.outside,
      ...rec.attempts.flatMap((attempt) => attempt.statements)
    ]
    const wheresOf = (label: string) => [
      ...new Set(
        statements
          .filter((statement) => statement.label === label)
          .map((statement) => (statement.args as { where: object }).where)
          // 收尾收集点赞投影也用这两张表的 findMany
          .filter((where) => !('like_by' in where))
          .map((where) => JSON.stringify(where))
      )
    ]
    for (const ref of ACCOUNT_PURGE_ORDER) {
      const table = ref.split('.')[0]
      expect(wheresOf(`${table}.findMany`)).toEqual([
        JSON.stringify({ user_id: TARGET })
      ])
      expect(wheresOf(`${table}.count`)).toEqual(wheresOf(`${table}.findMany`))
    }
  })
})
