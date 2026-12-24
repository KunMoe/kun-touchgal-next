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
  abandonBoundResourceObjectsMock,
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
  kickS3DeletionDrainMock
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
  abandonBoundResourceObjectsMock: vi.fn(),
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
  kickS3DeletionDrainMock: vi.fn()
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
  abandonBoundResourceObjects: abandonBoundResourceObjectsMock,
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
  MODERATION_SKIP: { intercept: false, queue: false, dryRun: false },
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

// 按前台入口的方式调用: 操作者, 加前台入口为它算出的守卫。
// 夹具用创作者 (role 2) 在补丁分区上传: 这是允许新用对象存储的最低角色与分区
const updateResource = (
  input: Parameters<typeof updateGameResource>[0],
  uid: number,
  role: KunRole
) => {
  const actor = kunTestActor({ uid, role })
  return updateGameResource(input, actor, 'front')
}

// 带 uploadToken 的是一次新上传; 不带的只凭 id 沿用库里的原文件
const s3Link = (
  uploadToken: string | undefined,
  overrides: Record<string, unknown> = {}
) => ({
  storage: 's3',
  uploadToken,
  code: '',
  password: '',
  ...overrides
})

const buildUpdateInput = (overrides: Record<string, unknown> = {}) => ({
  resourceId: 1,
  gameId: 10,
  section: 'patch',
  name: 'New name',
  note: '',
  links: [],
  type: ['manual'],
  language: ['zh-Hans'],
  platform: ['windows'],
  emulatorType: [],
  modelName: '',
  ...overrides
})

const buildCreateInput = (overrides: Record<string, unknown> = {}) => ({
  gameId: 10,
  section: 'patch',
  name: 'Res',
  note: '',
  links: [],
  type: ['manual'],
  language: ['zh-Hans'],
  platform: ['windows'],
  emulatorType: [],
  modelName: '',
  ...overrides
})

const buildSnapshot = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  status: 0,
  section: 'patch',
  user_id: 7,
  game_id: 10,
  name: 'Old name',
  note: '',
  model_name: '',
  links: [],
  ...overrides
})

const buildRow = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  status: 0,
  section: 'patch',
  user_id: 7,
  game_id: 10,
  name: 'Res',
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

const BOUND_A = { downloadLink: 'c-a', s3Key: 'k-a', size: 1 }

beforeEach(() => {
  vi.resetAllMocks()
  gameFindUniqueMock.mockResolvedValue({
    id: 10,
    unique_id: 'kun-10',
    name: 'Game'
  })
  resourceCountMock.mockResolvedValue(1)
  hasPendingModerationMock.mockResolvedValue(false)
  planTextModerationMock.mockResolvedValue({
    intercept: false,
    queue: false,
    dryRun: false
  })
  invalidateGameContentCacheMock.mockResolvedValue(undefined)
  recalcGameTypeMock.mockResolvedValue('kun-10')
  transactionResourceLockMock.mockResolvedValue({ status: 0, section: 'patch' })
  transactionLinkFindManyMock.mockResolvedValue([])
})

// 一次成功的 bind 已复制对象到随机段 finalKey 且删除 staging/token: 任何未落库
// 即返回的路径若不清理, 该对象无 DB 引用、无法重绑、无法重建 → 永久孤儿
describe('更新资源阶段一早退时清理已重绑对象', () => {
  it('后续链接 bind 失败时, 先清理已重绑对象再返回错误', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    bindUploadedResourceMock
      .mockResolvedValueOnce(BOUND_A)
      .mockResolvedValueOnce('您今日的上传大小已达到 5GB 限额')

    const input = buildUpdateInput({
      links: [s3Link('token-a'), s3Link('token-b')]
    })
    const result = await updateResource(input, 7, 2)

    expect(result).toBe('您今日的上传大小已达到 5GB 限额')
    expect(abandonBoundResourceObjectsMock).toHaveBeenCalledWith([
      { s3Key: 'k-a' }
    ])
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('后续链接 bind 抛错时, 先清理已重绑对象再原样抛出', async () => {
    // 抛错迭代自身在 _helper 内自清, 循环级 catch 只需清理历史条目
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    bindUploadedResourceMock
      .mockResolvedValueOnce(BOUND_A)
      .mockRejectedValueOnce(new Error('copy timeout'))

    const input = buildUpdateInput({
      links: [s3Link('token-a'), s3Link('token-b')]
    })
    await expect(updateResource(input, 7, 2)).rejects.toThrow('copy timeout')

    expect(abandonBoundResourceObjectsMock).toHaveBeenCalledWith([
      { s3Key: 'k-a' }
    ])
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('保留型链接资格预检失败时, 同样清理已重绑对象', async () => {
    // 快照 links 为空: id=5 的保留型链接找不到对应行, 预检失败
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    bindUploadedResourceMock.mockResolvedValueOnce(BOUND_A)

    const input = buildUpdateInput({
      links: [s3Link('token-a'), s3Link(undefined, { id: 5 })]
    })
    const result = await updateResource(input, 7, 2)

    expect(result).toBe('请先上传资源文件')
    expect(abandonBoundResourceObjectsMock).toHaveBeenCalledWith([
      { s3Key: 'k-a' }
    ])
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('事务抛错回滚时, 兜底清理后原样抛出', async () => {
    // 回滚连带撤销冲突分支的事务内入队, 必须在事务外兜底
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    bindUploadedResourceMock.mockResolvedValueOnce(BOUND_A)
    transactionMock.mockRejectedValue(new Error('db down'))

    const input = buildUpdateInput({ links: [s3Link('token-a')] })
    await expect(updateResource(input, 7, 2)).rejects.toThrow('db down')

    expect(abandonBoundResourceObjectsMock).toHaveBeenCalledWith([
      { s3Key: 'k-a' }
    ])
  })

  it('预筛在 S3 绑定之前完成, 预筛故障时尚无已绑对象可泄漏', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    bindUploadedResourceMock.mockResolvedValueOnce(BOUND_A)
    planTextModerationMock.mockRejectedValue(new Error('redis down'))

    const input = buildUpdateInput({ links: [s3Link('token-a')] })
    await expect(updateResource(input, 7, 2)).rejects.toThrow('redis down')

    expect(bindUploadedResourceMock).not.toHaveBeenCalled()
  })

  it('绑定与事务全部成功时不触发清理', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    bindUploadedResourceMock.mockResolvedValueOnce(BOUND_A)
    transactionMock.mockImplementation(
      async (callback: (client: typeof transactionClient) => unknown) =>
        callback(transactionClient)
    )
    transactionResourceUpdateMock.mockResolvedValue(buildRow())

    const input = buildUpdateInput({ links: [s3Link('token-a')] })
    const result = await updateResource(input, 7, 2)

    expect(typeof result).not.toBe('string')
    expect(abandonBoundResourceObjectsMock).not.toHaveBeenCalled()
  })
})

describe('创建资源循环早退时清理已绑定对象', () => {
  it('后续链接 bind 失败时, 先清理已绑定对象再返回错误', async () => {
    bindUploadedResourceMock
      .mockResolvedValueOnce(BOUND_A)
      .mockResolvedValueOnce('上传 token 已过期或不存在, 请重新上传文件')

    const input = buildCreateInput({
      links: [s3Link('token-a'), s3Link('token-b')]
    })
    const result = await createGameResource(
      input,
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(result).toBe('上传 token 已过期或不存在, 请重新上传文件')
    expect(abandonBoundResourceObjectsMock).toHaveBeenCalledWith([
      { s3Key: 'k-a' }
    ])
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('后续链接 bind 抛错时, 先清理已绑定对象再原样抛出', async () => {
    bindUploadedResourceMock
      .mockResolvedValueOnce(BOUND_A)
      .mockRejectedValueOnce(new Error('copy timeout'))

    const input = buildCreateInput({
      links: [s3Link('token-a'), s3Link('token-b')]
    })
    await expect(
      createGameResource(input, kunTestActor({ uid: 7, role: 2 }))
    ).rejects.toThrow('copy timeout')

    expect(abandonBoundResourceObjectsMock).toHaveBeenCalledWith([
      { s3Key: 'k-a' }
    ])
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('后续链接没带上传时, 同样清理已绑定对象', async () => {
    bindUploadedResourceMock.mockResolvedValueOnce(BOUND_A)

    const input = buildCreateInput({
      links: [s3Link('token-a'), s3Link(undefined)]
    })
    const result = await createGameResource(
      input,
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(result).toBe('请先上传资源文件')
    expect(abandonBoundResourceObjectsMock).toHaveBeenCalledWith([
      { s3Key: 'k-a' }
    ])
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('事务抛错回滚时, 兜底清理后原样抛出', async () => {
    bindUploadedResourceMock.mockResolvedValueOnce(BOUND_A)
    transactionMock.mockRejectedValue(new Error('db down'))

    const input = buildCreateInput({ links: [s3Link('token-a')] })
    await expect(
      createGameResource(input, kunTestActor({ uid: 7, role: 2 }))
    ).rejects.toThrow('db down')

    expect(abandonBoundResourceObjectsMock).toHaveBeenCalledWith([
      { s3Key: 'k-a' }
    ])
  })

  it('绑定与事务全部成功时不触发清理', async () => {
    bindUploadedResourceMock.mockResolvedValueOnce(BOUND_A)
    transactionMock.mockImplementation(
      async (callback: (client: typeof transactionClient) => unknown) =>
        callback(transactionClient)
    )
    transactionResourceCreateMock.mockResolvedValue(buildRow({ id: 2 }))

    const input = buildCreateInput({ links: [s3Link('token-a')] })
    const result = await createGameResource(
      input,
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(typeof result).not.toBe('string')
    expect(abandonBoundResourceObjectsMock).not.toHaveBeenCalled()
  })
})
