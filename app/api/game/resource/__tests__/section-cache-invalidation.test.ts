import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  gameFindUniqueMock,
  resourceFindUniqueMock,
  resourceCountMock,
  transactionMock,
  transactionResourceCreateMock,
  transactionResourceUpdateMock,
  transactionUserUpdateMock,
  transactionLedgerCreateManyMock,
  transactionGameUpdateMock,
  transactionResourceLockMock,
  transactionLinkFindManyMock,
  transactionLinkDeleteManyMock,
  transactionLinkCreateManyMock,
  bindUploadedResourceMock,
  enqueueResourceLinkDeletionsMock,
  recalcGameTypeMock,
  enqueueSearchOutboxMock,
  queueSearchSyncMock,
  planTextModerationMock,
  hasPendingModerationMock,
  enqueueTextModerationMock,
  invalidateGameResourceDetailCacheMock,
  invalidateResourceListCacheMock,
  invalidateGameContentCacheMock,
  invalidateUserSessionMock,
  invalidateUserPendingResourceCacheMock,
  createMessageMock,
  kickS3DeletionDrainMock,
  moderationSkip
} = vi.hoisted(() => ({
  gameFindUniqueMock: vi.fn(),
  resourceFindUniqueMock: vi.fn(),
  resourceCountMock: vi.fn(),
  transactionMock: vi.fn(),
  transactionResourceCreateMock: vi.fn(),
  transactionResourceUpdateMock: vi.fn(),
  transactionUserUpdateMock: vi.fn(),
  transactionLedgerCreateManyMock: vi.fn(),
  transactionGameUpdateMock: vi.fn(),
  transactionResourceLockMock: vi.fn(),
  transactionLinkFindManyMock: vi.fn(),
  transactionLinkDeleteManyMock: vi.fn(),
  transactionLinkCreateManyMock: vi.fn(),
  bindUploadedResourceMock: vi.fn(),
  enqueueResourceLinkDeletionsMock: vi.fn(),
  recalcGameTypeMock: vi.fn(),
  enqueueSearchOutboxMock: vi.fn(),
  queueSearchSyncMock: vi.fn(),
  planTextModerationMock: vi.fn(),
  hasPendingModerationMock: vi.fn(),
  enqueueTextModerationMock: vi.fn(),
  invalidateGameResourceDetailCacheMock: vi.fn(),
  invalidateResourceListCacheMock: vi.fn(),
  invalidateGameContentCacheMock: vi.fn(),
  invalidateUserSessionMock: vi.fn(),
  invalidateUserPendingResourceCacheMock: vi.fn(),
  createMessageMock: vi.fn(),
  kickS3DeletionDrainMock: vi.fn(),
  moderationSkip: { intercept: false, queue: false, dryRun: false }
}))

const transactionClient = {
  game_resource: {
    create: transactionResourceCreateMock,
    forUpdate: transactionResourceLockMock,
    updateFirst: transactionResourceUpdateMock
  },
  game_resource_link: {
    all: transactionLinkFindManyMock,
    deleteAndCount: transactionLinkDeleteManyMock,
    createAndCount: transactionLinkCreateManyMock
  },
  user: { updateFirst: transactionUserUpdateMock },
  point_ledger: { createAndCount: transactionLedgerCreateManyMock },
  game: { updateFirst: transactionGameUpdateMock }
}

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { first: gameFindUniqueMock },
    game_resource: {
      first: resourceFindUniqueMock,
      count: resourceCountMock
    },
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

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: invalidateUserSessionMock
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: vi.fn()
}))

vi.mock('~/server/resource/pendingResourceCache', () => ({
  invalidateUserPendingResourceCache: invalidateUserPendingResourceCacheMock
}))

vi.mock('~/server/search/sync', () => ({
  enqueueSearchOutbox: enqueueSearchOutboxMock,
  queueSearchSync: queueSearchSyncMock
}))

vi.mock('~/server/storage/s3Outbox', () => ({
  kickS3DeletionDrain: kickS3DeletionDrainMock
}))

vi.mock('~/server/moderation/submit', () => ({
  MODERATION_SKIP: moderationSkip,
  enqueueTextModeration: enqueueTextModerationMock,
  hasPendingModeration: hasPendingModerationMock,
  planTextModeration: planTextModerationMock
}))

vi.mock('~/server/message/message', () => ({
  createMessage: createMessageMock
}))

import { createGameResource } from '~/app/api/game/resource/create'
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

const resourceInput: Parameters<typeof createGameResource>[0] = {
  gameId: 10,
  section: 'galgame',
  name: 'Resource',
  note: 'Note',
  type: ['patch'],
  language: ['zh-cn'],
  platform: ['windows'],
  emulatorType: [],
  modelName: '',
  links: [
    {
      storage: 'user',
      content: 'https://example.com/file',
      size: '1 MB',
      code: '',
      password: ''
    }
  ]
}

const buildStoredResource = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  name: resourceInput.name,
  section: resourceInput.section,
  type: resourceInput.type,
  language: resourceInput.language,
  note: resourceInput.note,
  platform: resourceInput.platform,
  emulator_type: [],
  model_name: '',
  download: 0,
  links: [
    {
      id: 2,
      ...resourceInput.links[0],
      s3_key: '',
      sort_order: 0,
      download: 0
    }
  ],
  status: 0,
  user_id: 7,
  game_id: 10,
  created: new Date('2026-01-01T00:00:00.000Z'),
  user: {
    id: 7,
    name: 'User',
    avatar: '',
    role: 2,
    game_resource: 1
  },
  game: { unique_id: 'game-10' },
  // 发布 / 编辑的响应与资源列表同一份 include: 点赞数与访客自己的点赞关系
  like_by: { total: 0, mine: [] },
  ...overrides
})

beforeEach(() => {
  vi.resetAllMocks()
  transactionLinkFindManyMock.mockResolvedValue([])
  hasPendingModerationMock.mockResolvedValue(false)
  planTextModerationMock.mockResolvedValue(moderationSkip)
  invalidateGameContentCacheMock.mockResolvedValue(undefined)
  gameFindUniqueMock.mockResolvedValue({
    id: 10,
    unique_id: 'game-10',
    name: 'Game'
  })
  resourceCountMock.mockResolvedValue(3)
  transactionMock.mockImplementation(
    async (callback: (client: typeof transactionClient) => unknown) =>
      callback(transactionClient)
  )
  transactionUserUpdateMock.mockResolvedValue({})
  transactionGameUpdateMock.mockResolvedValue({})
  // 行锁读回与快照一致的行以通过 update.ts 的锁下守卫复检, 维持既有用例语义
  transactionResourceLockMock.mockResolvedValue({
    status: 0,
    section: 'galgame'
  })
})

// 资源详情缓存装 status=0 的全部 section, 资源列表只列 section='patch':
// 两个缓存的失效闸门必须分开, 否则 galgame section 的变更会漏掉详情缓存
describe('资源写入按 section 分派缓存失效', () => {
  it('创建 section=galgame 的公开资源只失效详情缓存', async () => {
    transactionResourceCreateMock.mockResolvedValue(buildStoredResource())

    await createGameResource(resourceInput, kunTestActor({ uid: 7, role: 2 }))

    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledTimes(1)
    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledWith(10)
    expect(invalidateResourceListCacheMock).not.toHaveBeenCalled()
  })

  it('创建 section=patch 的公开资源两个缓存都失效', async () => {
    transactionResourceCreateMock.mockResolvedValue(
      buildStoredResource({ section: 'patch' })
    )

    await createGameResource(
      { ...resourceInput, section: 'patch' },
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledTimes(1)
    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledWith(10)
    expect(invalidateResourceListCacheMock).toHaveBeenCalledTimes(1)
  })

  it('创建待审核资源两个缓存都不失效', async () => {
    transactionResourceCreateMock.mockResolvedValue(
      buildStoredResource({ status: 2 })
    )

    await createGameResource(resourceInput, kunTestActor({ uid: 7, role: 2 }))

    expect(invalidateGameResourceDetailCacheMock).not.toHaveBeenCalled()
    expect(invalidateResourceListCacheMock).not.toHaveBeenCalled()
    // 游戏详情照样失效: 新建写了 game 的 resource_update_time 并重算了聚合
    expect(invalidateGameContentCacheMock.mock.calls).toEqual([['game-10']])
  })

  it('更新 section=galgame 的公开资源只失效详情缓存', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildStoredResource())
    transactionResourceUpdateMock.mockResolvedValue(buildStoredResource())

    await updateResource({ ...resourceInput, resourceId: 1 }, 7, 2)

    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledTimes(1)
    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledWith(10)
    expect(invalidateResourceListCacheMock).not.toHaveBeenCalled()
  })

  it('更新把 section 从 patch 改为 galgame 时两个缓存都失效', async () => {
    resourceFindUniqueMock.mockResolvedValue(
      buildStoredResource({ section: 'patch' })
    )
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'patch'
    })
    transactionResourceUpdateMock.mockResolvedValue(buildStoredResource())

    await updateResource({ ...resourceInput, resourceId: 1 }, 7, 2)

    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledTimes(1)
    expect(invalidateGameResourceDetailCacheMock).toHaveBeenCalledWith(10)
    expect(invalidateResourceListCacheMock).toHaveBeenCalledTimes(1)
  })
})
