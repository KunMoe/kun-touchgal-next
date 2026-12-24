import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  resourceFindUniqueMock,
  gameFindUniqueMock,
  transactionMock,
  transactionResourceLockMock,
  transactionLinkFindManyMock,
  transactionLinkDeleteManyMock,
  transactionLinkCreateManyMock,
  transactionResourceUpdateMock,
  transactionGameUpdateMock,
  bindUploadedResourceMock,
  enqueueResourceLinkDeletionsMock,
  recalcGameTypeMock,
  enqueueTextModerationMock,
  hasPendingModerationMock,
  planTextModerationMock,
  enqueueSearchOutboxMock,
  queueSearchSyncMock,
  invalidateGameResourceDetailCacheMock,
  invalidateResourceListCacheMock,
  invalidateGameContentCacheMock,
  invalidateUserPendingResourceCacheMock,
  kickS3DeletionDrainMock
} = vi.hoisted(() => ({
  resourceFindUniqueMock: vi.fn(),
  gameFindUniqueMock: vi.fn(),
  transactionMock: vi.fn(),
  transactionResourceLockMock: vi.fn(),
  transactionLinkFindManyMock: vi.fn(),
  transactionLinkDeleteManyMock: vi.fn(),
  transactionLinkCreateManyMock: vi.fn(),
  transactionResourceUpdateMock: vi.fn(),
  transactionGameUpdateMock: vi.fn(),
  bindUploadedResourceMock: vi.fn(),
  enqueueResourceLinkDeletionsMock: vi.fn(),
  recalcGameTypeMock: vi.fn(),
  enqueueTextModerationMock: vi.fn(),
  hasPendingModerationMock: vi.fn(),
  planTextModerationMock: vi.fn(),
  enqueueSearchOutboxMock: vi.fn(),
  queueSearchSyncMock: vi.fn(),
  invalidateGameResourceDetailCacheMock: vi.fn(),
  invalidateResourceListCacheMock: vi.fn(),
  invalidateGameContentCacheMock: vi.fn(),
  invalidateUserPendingResourceCacheMock: vi.fn(),
  kickS3DeletionDrainMock: vi.fn()
}))

const transactionClient = {
  game_resource: {
    forUpdate: transactionResourceLockMock,
    updateFirst: transactionResourceUpdateMock
  },
  game_resource_link: {
    all: transactionLinkFindManyMock,
    deleteAndCount: transactionLinkDeleteManyMock,
    createAndCount: transactionLinkCreateManyMock
  },
  game: { updateFirst: transactionGameUpdateMock }
}

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_resource: { first: resourceFindUniqueMock },
    game: { first: gameFindUniqueMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/game/resource/_helper', () => ({
  bindUploadedResource: bindUploadedResourceMock,
  enqueueResourceLinkDeletions: enqueueResourceLinkDeletionsMock,
  recalcGameType: recalcGameTypeMock
}))

vi.mock('~/server/game/resource/cache', () => ({
  invalidateGameResourceDetailCache: invalidateGameResourceDetailCacheMock
}))

vi.mock('~/server/resource/cache', () => ({
  invalidateResourceListCache: invalidateResourceListCacheMock
}))

vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCache: invalidateGameContentCacheMock
}))

vi.mock('~/server/resource/pendingResourceCache', () => ({
  invalidateUserPendingResourceCache: invalidateUserPendingResourceCacheMock
}))

vi.mock('~/server/moderation/submit', () => ({
  MODERATION_SKIP: { queue: false, intercept: false, dryRun: false },
  enqueueTextModeration: enqueueTextModerationMock,
  hasPendingModeration: hasPendingModerationMock,
  planTextModeration: planTextModerationMock
}))

vi.mock('~/server/search/sync', () => ({
  enqueueSearchOutbox: enqueueSearchOutboxMock,
  queueSearchSync: queueSearchSyncMock
}))

vi.mock('~/server/storage/s3Outbox', () => ({
  kickS3DeletionDrain: kickS3DeletionDrainMock
}))

import { resourceSubject } from '~/server/moderation/subject'
import { updateGameResource } from '~/app/api/game/resource/update'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'
import type { KunRole } from '~/constants/role'

// 按前台入口的方式调用: 操作者, 加前台入口为它算出的守卫
const updateResource = (
  input: Parameters<typeof updateGameResource>[0],
  uid: number,
  role: KunRole
) => {
  const actor = kunTestActor({ uid, role })
  return updateGameResource(input, actor, 'front')
}

type UpdateInput = Parameters<typeof updateGameResource>[0]

const buildInput = (overrides: Partial<UpdateInput> = {}): UpdateInput => ({
  resourceId: 1,
  gameId: 10,
  section: 'galgame',
  name: 'New name',
  note: '',
  links: [
    {
      storage: 'user',
      content: 'https://example.com',
      size: '100MB',
      code: '',
      password: ''
    }
  ],
  type: ['manual'],
  language: ['zh-Hans'],
  platform: ['windows'],
  emulatorType: [],
  modelName: '',
  ...overrides
})

// 事务外预取的快照, 权限判定与 S3 链接收集用它
const buildSnapshot = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  status: 0,
  section: 'galgame',
  user_id: 7,
  game_id: 10,
  name: 'Old name',
  note: '',
  model_name: '',
  links: [],
  ...overrides
})

// 事务内 update 的返回值, 即该行被覆写后的真实状态
const buildUpdated = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  status: 0,
  section: 'galgame',
  user_id: 7,
  game_id: 10,
  name: 'New name',
  note: '',
  model_name: '',
  emulator_type: [],
  type: ['manual'],
  language: ['zh-Hans'],
  platform: ['windows'],
  download: 0,
  created: new Date('2026-01-01'),
  user: {
    id: 7,
    name: 'User',
    avatar: '',
    role: 1,
    game_resource: 1
  },
  game: { unique_id: 'kun-10' },
  // 发布 / 编辑的响应与资源列表同一份 include: 点赞数与访客自己的点赞关系
  like_by: { total: 0, mine: [] },
  links: [],
  ...overrides
})

const INTERCEPT = { queue: true, intercept: true, dryRun: false }
const SKIP = { queue: false, intercept: false, dryRun: false }

beforeEach(() => {
  vi.resetAllMocks()
  transactionLinkFindManyMock.mockResolvedValue([])
  gameFindUniqueMock.mockResolvedValue({ id: 10 })
  hasPendingModerationMock.mockResolvedValue(false)
  invalidateGameContentCacheMock.mockResolvedValue(undefined)
  recalcGameTypeMock.mockResolvedValue('game-10')
  transactionResourceLockMock.mockResolvedValue({
    status: 0,
    section: 'galgame'
  })
  transactionMock.mockImplementation(
    async (callback: (client: typeof transactionClient) => unknown) =>
      callback(transactionClient)
  )
})

// 闸门读事务内行锁读到的 update 前状态而非事务外快照:
// 两者之间存在并发 approve (2→0) / AI 审核放行 (3→0) / 隐藏 (0→1) 的窗口
describe('更新资源按 update 前的行锁状态分派缓存失效', () => {
  // 快照 status=3, 并发 AI 审核放行后该行已是 0, 编辑的预筛拦截又写回 3:
  // 用快照判定 wasPublic=false 且 isPublic=false, 三个失效全部漏掉
  it('快照为待审核但 update 前已被放行, 编辑拦截后三个缓存全部失效', async () => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({ status: 3, section: 'patch' })
    )
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'patch'
    })
    planTextModerationMock.mockResolvedValue(INTERCEPT)
    transactionResourceUpdateMock.mockResolvedValue(
      buildUpdated({ status: 3, section: 'patch' })
    )

    await updateResource(buildInput({ section: 'patch' }), 9, 3)

    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledTimes(1)
    expect(invalidateResourceListCacheMock).toHaveBeenCalledTimes(1)
    expect(invalidateUserPendingResourceCacheMock).toHaveBeenCalledWith(7)
  })

  // 反向: 快照 status=0, 并发隐藏后该行已是 1, 锁下复检拒绝写入
  it('快照为公开但 update 前已被隐藏, 拒绝写入且不失效', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    transactionResourceLockMock.mockResolvedValue({
      status: 1,
      section: 'galgame'
    })

    planTextModerationMock.mockResolvedValue(SKIP)

    const result = await updateResource(buildInput({ name: 'Old name' }), 9, 3)

    expect(result).toBe('未找到该资源')
    // 提交的送审字段与库中快照各成一个主体交给预筛, 由预筛判定是否重审
    const fields = { name: 'Old name', note: '', modelName: '' }
    expect(planTextModerationMock).toHaveBeenCalledWith(
      resourceSubject({
        ...fields,
        links: [
          {
            storage: 'user',
            content: 'https://example.com',
            size: '100MB',
            code: '',
            password: ''
          }
        ]
      }),
      {
        actor: expect.objectContaining({ uid: 9, role: 3 }),
        previous: resourceSubject({ ...fields, links: [] })
      }
    )
    expect(transactionResourceUpdateMock).not.toHaveBeenCalled()
    expect(invalidateGameResourceDetailCacheMock).not.toHaveBeenCalled()
    expect(invalidateResourceListCacheMock).not.toHaveBeenCalled()
  })

  it('公开资源正常编辑保持失效行为', async () => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({ section: 'patch' })
    )
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'patch'
    })
    planTextModerationMock.mockResolvedValue({
      queue: true,
      intercept: false,
      dryRun: true
    })
    transactionResourceUpdateMock.mockResolvedValue(
      buildUpdated({ section: 'patch' })
    )

    await updateResource(buildInput({ section: 'patch' }), 7, 1)

    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledTimes(1)
    expect(invalidateResourceListCacheMock).toHaveBeenCalledTimes(1)
    expect(invalidateUserPendingResourceCacheMock).not.toHaveBeenCalled()
  })

  it('无并发时编辑待审资源被拦截, 不触发公开缓存与 pending 失效', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot({ status: 3 }))
    transactionResourceLockMock.mockResolvedValue({
      status: 3,
      section: 'galgame'
    })
    planTextModerationMock.mockResolvedValue(INTERCEPT)
    transactionResourceUpdateMock.mockResolvedValue(buildUpdated({ status: 3 }))

    await updateResource(buildInput(), 9, 3)

    expect(invalidateGameResourceDetailCacheMock).not.toHaveBeenCalled()
    expect(invalidateResourceListCacheMock).not.toHaveBeenCalled()
    expect(invalidateUserPendingResourceCacheMock).not.toHaveBeenCalled()
    // 游戏详情照样失效: 编辑写了 game 的 resource_update_time 并重算了聚合
    expect(invalidateGameContentCacheMock.mock.calls).toEqual([['kun-10']])
  })

  // 内容更新 (第一条语句) 返回的行仍是公开态; 转待审核是随后单独的一条写入。响应里的
  // status 与提交后的缓存闸门必须读后者, 且它要排在聚合重算之前 (重算只读公开资源)
  it('被拦截时响应与缓存闸门读「转待审核」那条写入的结果, 且它先于聚合重算', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    planTextModerationMock.mockResolvedValue(INTERCEPT)
    transactionResourceUpdateMock
      .mockResolvedValueOnce(buildUpdated({ status: 0 }))
      .mockResolvedValueOnce({ status: 3 })

    const result = await updateResource(buildInput(), 7, 1)

    expect(result).toMatchObject({ status: 3 })
    expect(transactionResourceUpdateMock.mock.calls[1][0]).toEqual({
      where: { id: 1 },
      data: { status: 3 },
      select: { status: true }
    })
    expect(
      transactionResourceUpdateMock.mock.invocationCallOrder[1]
    ).toBeLessThan(recalcGameTypeMock.mock.invocationCallOrder[0])
    // 0→3: 作者的「有待审资源」标记翻真
    expect(invalidateUserPendingResourceCacheMock).toHaveBeenCalledWith(7)
  })

  it('公开资源被拦截转待审, 失效详情缓存与 pending 缓存', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    planTextModerationMock.mockResolvedValue(INTERCEPT)
    transactionResourceUpdateMock.mockResolvedValue(buildUpdated({ status: 3 }))

    await updateResource(buildInput(), 7, 1)

    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledTimes(1)
    expect(invalidateResourceListCacheMock).not.toHaveBeenCalled()
    expect(invalidateUserPendingResourceCacheMock).toHaveBeenCalledWith(7)
  })
})

// 写入体逐字段列出校验结构里的字段。展开整个输入的话, 以后新增的字段 (比如 status)
// 会不经意落库, 绕过「status 只在 server/content 的命令里写」(kun/inv-content-06)
describe('资源编辑写入的字段', () => {
  it('只写列出的字段、联动字段与链接; 输入里多出来的键不落库', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    planTextModerationMock.mockResolvedValue(SKIP)
    transactionResourceUpdateMock.mockResolvedValue(buildUpdated())

    await updateResource(
      buildInput({
        note: '备注',
        status: 2,
        download: 999
      } as Partial<UpdateInput>),
      7,
      1
    )

    const { data } = transactionResourceUpdateMock.mock.calls[0][0]
    expect(Object.keys(data).sort()).toEqual([
      'emulator_type',
      'language',
      'model_name',
      'name',
      'note',
      'platform',
      'section',
      'type'
    ])
    expect(data).toMatchObject({
      section: 'galgame',
      name: 'New name',
      note: '备注',
      type: ['manual'],
      language: ['zh-Hans'],
      platform: ['windows'],
      emulator_type: [],
      model_name: ''
    })
    // 链接整体换行: 删光这个资源的, 再按提交的顺序重建
    expect(transactionLinkDeleteManyMock.mock.calls).toEqual([
      [{ where: { resource_id: 1 } }]
    ])
    expect(transactionLinkCreateManyMock.mock.calls).toEqual([
      [
        {
          data: [
            {
              resource_id: 1,
              storage: 'user',
              content: 'https://example.com',
              size: '100MB',
              code: '',
              password: '',
              hash: '',
              s3_key: '',
              sort_order: 0,
              download: 0
            }
          ]
        }
      ]
    ])
  })
})
