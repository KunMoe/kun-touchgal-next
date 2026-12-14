import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'

// 顶层客户端与事务客户端各一套: 提交时的判定必须读事务里的那一套 (行锁之下)
const { top, tx } = vi.hoisted(() => {
  const client = () => ({
    user: { findUnique: vi.fn() },
    patch_resource: { count: vi.fn() },
    creator_application: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      count: vi.fn(),
      create: vi.fn()
    }
  })
  return {
    top: { ...client(), $transaction: vi.fn() },
    tx: { ...client(), $queryRaw: vi.fn() }
  }
})

vi.mock('~/prisma/index', () => ({ prisma: top }))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import {
  getCreatorEligibility,
  listCreatorApplications,
  readCreatorApplicant,
  submitCreatorApplication
} from '~/server/ticket/creatorApplication'

type Client = typeof top | typeof tx

const UID = 7

const ALREADY_CREATOR = '您已经是一名创作者了! 无需重复申请'
const PENDING = '您有一条正在进行中的申请, 请等待该申请的完成'
const TOO_FEW_RESOURCES = '您暂时不可以申请成为创作者, 您可以继续发布资源'
const USER_GONE = '未找到该用户'

// 库里的状态: user.role (null = 没有这一行)、名下资源数、待处理申请的 id
const seed = (
  client: Client,
  state: { role: number | null; resources: number; pending?: number }
) => {
  client.user.findUnique.mockResolvedValue(
    state.role === null ? null : { role: state.role }
  )
  client.patch_resource.count.mockResolvedValue(state.resources)
  client.creator_application.findFirst.mockResolvedValue(
    state.pending === undefined ? null : { id: state.pending }
  )
}

const dataReads = (client: Client): Mock[] => [
  client.user.findUnique,
  client.patch_resource.count,
  client.creator_application.findFirst,
  client.creator_application.create
]

const joinSql = (call: unknown[]) =>
  (call[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ').trim()

beforeEach(() => {
  vi.resetAllMocks()
  seed(top, { role: 1, resources: 3 })
  seed(tx, { role: 1, resources: 3 })
  tx.$queryRaw.mockResolvedValue([{ id: UID }])
  tx.creator_application.create.mockResolvedValue({ id: 1 })
  // 事务回调里 ctx.fail 抛出的中止要原样冒到 kunTx: mock 不吞异常
  top.$transaction.mockImplementation(
    async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)
  )
})

describe('getCreatorEligibility', () => {
  it('没有会话: 游客, 不查库', async () => {
    await expect(getCreatorEligibility(null)).resolves.toEqual({
      kind: 'guest'
    })
    for (const read of dataReads(top)) {
      expect(read).not.toHaveBeenCalled()
    }
  })

  it('账号已不在: 按游客', async () => {
    seed(top, { role: null, resources: 3 })

    await expect(getCreatorEligibility(UID)).resolves.toEqual({
      kind: 'guest'
    })
  })

  // 角色只看库里的: 会话里的角色不是入参 (刚被提拔的人会话里还是旧角色)
  it('角色读库里的 user.role', async () => {
    await getCreatorEligibility(UID)

    expect(top.user.findUnique).toHaveBeenCalledWith({
      where: { id: UID },
      select: { role: true }
    })
  })

  // 已经是创作者就不必再看资源数与申请: 资源不足、挂着待处理的申请都不改变结论
  it.each([2, 3, 4])(
    'role %i 是创作者: 先于资源数与待处理的申请判定, 两者都不查',
    async (role) => {
      seed(top, { role, resources: 0, pending: 9 })

      await expect(getCreatorEligibility(UID)).resolves.toEqual({
        kind: 'creator'
      })
      expect(top.patch_resource.count).not.toHaveBeenCalled()
      expect(top.creator_application.findFirst).not.toHaveBeenCalled()
    }
  )

  // 资源数够不够都一样: 已经申请过的人看到的是「审核中」, 不是「资源不足」或「可以申请」
  it.each([0, 5])(
    '有待处理的申请: 先于资源数判定 (资源数 %i)',
    async (resources) => {
      seed(top, { role: 1, resources, pending: 9 })

      await expect(getCreatorEligibility(UID)).resolves.toEqual({
        kind: 'pending',
        applicationId: 9,
        resourceCount: resources
      })
      expect(top.creator_application.findFirst).toHaveBeenCalledWith({
        where: { user_id: UID, status: 'pending' },
        select: { id: true }
      })
    }
  )

  it('资源数到 3 可以申请, 2 不够; 数的是名下的全部资源', async () => {
    await expect(getCreatorEligibility(UID)).resolves.toEqual({
      kind: 'eligible',
      resourceCount: 3
    })
    expect(top.patch_resource.count).toHaveBeenCalledWith({
      where: { user_id: UID }
    })

    seed(top, { role: 1, resources: 2 })
    await expect(getCreatorEligibility(UID)).resolves.toEqual({
      kind: 'insufficient',
      resourceCount: 2
    })
  })
})

describe('submitCreatorApplication', () => {
  // 同一个人的两次提交在 user 行锁上排队: 锁必须是事务里的第一条语句
  it('先锁申请人的 user 行, 再在事务里判定, 可以申请才插入', async () => {
    // 顶层客户端看到的是另一种状态: 判定若没走事务客户端, 结论会不同
    seed(top, { role: 2, resources: 0 })

    await expect(submitCreatorApplication(UID)).resolves.toEqual({})

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1)
    expect(joinSql(tx.$queryRaw.mock.calls[0])).toBe(
      'SELECT id FROM "user" WHERE id = ? FOR UPDATE'
    )
    expect(tx.$queryRaw.mock.calls[0][1]).toBe(UID)
    for (const read of dataReads(tx)) {
      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        read.mock.invocationCallOrder[0]
      )
    }

    expect(tx.user.findUnique).toHaveBeenCalledTimes(1)
    for (const read of dataReads(top)) {
      expect(read).not.toHaveBeenCalled()
    }
    expect(tx.creator_application.create).toHaveBeenCalledWith({
      data: { user_id: UID }
    })
  })

  it.each([
    ['已经是创作者', { role: 2, resources: 3 }, ALREADY_CREATOR],
    ['有待处理的申请', { role: 1, resources: 3, pending: 9 }, PENDING],
    ['资源不足', { role: 1, resources: 2 }, TOO_FEW_RESOURCES],
    // 锁住之后、判定之前账号没了
    ['判定时账号已不在', { role: null, resources: 3 }, USER_GONE]
  ] as const)('%s: 回对应的文案, 不插入', async (_name, state, message) => {
    seed(tx, state)

    await expect(submitCreatorApplication(UID)).resolves.toBe(message)
    expect(tx.creator_application.create).not.toHaveBeenCalled()
  })

  it('user 行不存在: 不判定也不插入', async () => {
    tx.$queryRaw.mockResolvedValue([])

    await expect(submitCreatorApplication(UID)).resolves.toBe(USER_GONE)
    expect(tx.user.findUnique).not.toHaveBeenCalled()
    expect(tx.creator_application.create).not.toHaveBeenCalled()
  })
})

describe('listCreatorApplications', () => {
  const created = new Date('2026-12-01T00:00:00.000Z')

  it('按 created 再按 id 倒序分页, 总数是全部申请', async () => {
    top.creator_application.findMany.mockResolvedValue([])
    top.creator_application.count.mockResolvedValue(31)

    await expect(
      listCreatorApplications({ page: 2, limit: 30 })
    ).resolves.toEqual({ creators: [], total: 31 })

    // 同毫秒并列行只按 created 排序时 skip/take 会跨页重复或丢失, 须带 id 决胜
    expect(top.creator_application.findMany).toHaveBeenCalledWith({
      select: {
        id: true,
        status: true,
        created: true,
        user: {
          select: {
            id: true,
            name: true,
            avatar: true,
            _count: { select: { patch_resource: true } }
          }
        }
      },
      orderBy: [{ created: 'desc' }, { id: 'desc' }],
      skip: 30,
      take: 30
    })
    expect(top.creator_application.count).toHaveBeenCalledWith()
  })

  it('DTO: 申请人只带 id / 名字 / 头像, 资源数取自 _count', async () => {
    top.creator_application.findMany.mockResolvedValue([
      {
        id: 3,
        status: 'declined',
        created,
        user: {
          id: UID,
          name: 'kun',
          avatar: 'avatar.webp',
          _count: { patch_resource: 4 }
        }
      }
    ])
    top.creator_application.count.mockResolvedValue(1)

    await expect(
      listCreatorApplications({ page: 1, limit: 30 })
    ).resolves.toEqual({
      creators: [
        {
          id: 3,
          status: 'declined',
          user: { id: UID, name: 'kun', avatar: 'avatar.webp' },
          patchResourceCount: 4,
          created: created.toISOString()
        }
      ],
      total: 1
    })
  })
})

describe('readCreatorApplicant', () => {
  it('申请人取自申请行, 带名字与名下资源数', async () => {
    top.creator_application.findUnique.mockResolvedValue({
      user_id: UID,
      user: { name: 'kun' }
    })
    top.patch_resource.count.mockResolvedValue(4)

    await expect(readCreatorApplicant(3)).resolves.toEqual({
      uid: UID,
      name: 'kun',
      resourceCount: 4
    })
    expect(top.creator_application.findUnique).toHaveBeenCalledWith({
      where: { id: 3 },
      select: { user_id: true, user: { select: { name: true } } }
    })
    expect(top.patch_resource.count).toHaveBeenCalledWith({
      where: { user_id: UID }
    })
  })

  it('申请不存在: null, 不数资源', async () => {
    top.creator_application.findUnique.mockResolvedValue(null)

    await expect(readCreatorApplicant(3)).resolves.toBeNull()
    expect(top.patch_resource.count).not.toHaveBeenCalled()
  })
})
