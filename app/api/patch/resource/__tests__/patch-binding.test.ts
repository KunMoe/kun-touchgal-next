import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  patchFindUniqueMock,
  resourceFindUniqueMock,
  resourceCountMock,
  transactionMock,
  transactionResourceCreateMock,
  transactionResourceUpdateMock,
  transactionUserUpdateMock,
  transactionLedgerCreateManyMock,
  transactionPatchUpdateMock,
  transactionQueryRawMock,
  transactionLinkFindManyMock,
  bindUploadedResourceMock,
  enqueueResourceLinkDeletionsMock,
  recalcPatchTypeMock,
  enqueueSearchOutboxMock,
  queueSearchSyncMock,
  planTextModerationMock,
  hasPendingModerationMock,
  enqueueTextModerationMock,
  invalidateResourceListCacheMock,
  invalidatePatchContentCacheMock,
  invalidateUserSessionMock,
  invalidateUserPendingResourceCacheMock,
  createMessageMock,
  kickS3DeletionDrainMock,
  moderationSkip
} = vi.hoisted(() => ({
  patchFindUniqueMock: vi.fn(),
  resourceFindUniqueMock: vi.fn(),
  resourceCountMock: vi.fn(),
  transactionMock: vi.fn(),
  transactionResourceCreateMock: vi.fn(),
  transactionResourceUpdateMock: vi.fn(),
  transactionUserUpdateMock: vi.fn(),
  transactionLedgerCreateManyMock: vi.fn(),
  transactionPatchUpdateMock: vi.fn(),
  transactionQueryRawMock: vi.fn(),
  transactionLinkFindManyMock: vi.fn(),
  bindUploadedResourceMock: vi.fn(),
  enqueueResourceLinkDeletionsMock: vi.fn(),
  recalcPatchTypeMock: vi.fn(),
  enqueueSearchOutboxMock: vi.fn(),
  queueSearchSyncMock: vi.fn(),
  planTextModerationMock: vi.fn(),
  hasPendingModerationMock: vi.fn(),
  enqueueTextModerationMock: vi.fn(),
  invalidateResourceListCacheMock: vi.fn(),
  invalidatePatchContentCacheMock: vi.fn(),
  invalidateUserSessionMock: vi.fn(),
  invalidateUserPendingResourceCacheMock: vi.fn(),
  createMessageMock: vi.fn(),
  kickS3DeletionDrainMock: vi.fn(),
  moderationSkip: { intercept: false, queue: false, dryRun: false }
}))

const transactionClient = {
  patch_resource: {
    create: transactionResourceCreateMock,
    update: transactionResourceUpdateMock
  },
  patch_resource_link: { findMany: transactionLinkFindManyMock },
  user: { update: transactionUserUpdateMock },
  point_ledger: { createMany: transactionLedgerCreateManyMock },
  patch: { update: transactionPatchUpdateMock },
  $queryRaw: transactionQueryRawMock
}

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch: { findUnique: patchFindUniqueMock },
    patch_resource: {
      findUnique: resourceFindUniqueMock,
      count: resourceCountMock
    },
    $transaction: transactionMock
  }
}))

vi.mock('~/server/patch/resource/_helper', () => ({
  bindUploadedResource: bindUploadedResourceMock,
  enqueueResourceLinkDeletions: enqueueResourceLinkDeletionsMock,
  recalcPatchType: recalcPatchTypeMock
}))

vi.mock('~/server/resource/cache', () => ({
  invalidateResourceListCache: invalidateResourceListCacheMock
}))

vi.mock('~/server/patch/cache', () => ({
  invalidatePatchContentCache: invalidatePatchContentCacheMock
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

import { createPatchResource } from '~/app/api/patch/resource/create'
import { updatePatchResource } from '~/app/api/patch/resource/update'
import { resourceViewerInclude } from '~/app/api/patch/resource/_dto'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'
import type { KunRole } from '~/constants/role'

// 按前台入口的方式调用: 操作者, 加前台入口为它算出的守卫
const updateResource = (
  input: Parameters<typeof updatePatchResource>[0],
  uid: number,
  role: KunRole
) => {
  const actor = kunTestActor({ uid, role })
  return updatePatchResource(input, actor, 'front')
}

const resourceInput: Parameters<typeof createPatchResource>[0] = {
  patchId: 10,
  section: 'patch',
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

const storedResource = {
  id: 1,
  name: resourceInput.name,
  section: resourceInput.section,
  type: resourceInput.type,
  language: resourceInput.language,
  note: resourceInput.note,
  platform: resourceInput.platform,
  emulator_type: [],
  model_name: '',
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
  patch_id: 10,
  created: new Date('2026-01-01T00:00:00.000Z'),
  user: {
    id: 7,
    name: 'User',
    avatar: '',
    role: 2,
    _count: { patch_resource: 1 }
  },
  patch: { unique_id: 'patch-10' },
  _count: { like_by: 0 },
  like_by: []
}

beforeEach(() => {
  vi.clearAllMocks()
  transactionLinkFindManyMock.mockResolvedValue([])
  hasPendingModerationMock.mockResolvedValue(false)
  planTextModerationMock.mockResolvedValue(moderationSkip)
  invalidatePatchContentCacheMock.mockResolvedValue(undefined)
  transactionMock.mockImplementation(
    async (callback: (client: typeof transactionClient) => unknown) =>
      callback(transactionClient)
  )
  transactionResourceCreateMock.mockResolvedValue(storedResource)
  transactionResourceUpdateMock.mockResolvedValue(storedResource)
  transactionUserUpdateMock.mockResolvedValue({})
  transactionLedgerCreateManyMock.mockResolvedValue({ count: 1 })
  transactionPatchUpdateMock.mockResolvedValue({})
  // 行锁读回与快照一致的行以通过 update.ts 的锁下守卫复检, 维持既有用例语义
  transactionQueryRawMock.mockResolvedValue([{ status: 0, section: 'patch' }])
})

describe('资源写入 patch 绑定', () => {
  it('拒绝用自有资源更新其他 patch', async () => {
    resourceFindUniqueMock.mockResolvedValue({
      ...storedResource,
      links: []
    })

    const result = await updateResource(
      { ...resourceInput, resourceId: 1, patchId: 20 },
      7,
      2
    )

    expect(result).toBe('资源与 Galgame 不匹配')
    expect(bindUploadedResourceMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
    expect(recalcPatchTypeMock).not.toHaveBeenCalled()
    expect(enqueueSearchOutboxMock).not.toHaveBeenCalled()
    expect(queueSearchSyncMock).not.toHaveBeenCalled()
  })

  it('patch 在资源查询后被删除时不绑定 S3 文件', async () => {
    resourceFindUniqueMock.mockResolvedValue({
      ...storedResource,
      links: []
    })
    patchFindUniqueMock.mockResolvedValue(null)

    const result = await updateResource(
      {
        ...resourceInput,
        resourceId: 1,
        links: [
          { storage: 's3', uploadToken: 'upload-token', code: '', password: '' }
        ]
      },
      7,
      2
    )

    expect(result).toBe('未找到该资源对应的 Galgame 信息, 请确认 Galgame 存在')
    expect(bindUploadedResourceMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('更新资源时只写入资源真实关联的 patch', async () => {
    resourceFindUniqueMock.mockResolvedValue({
      ...storedResource,
      links: []
    })
    patchFindUniqueMock.mockResolvedValue({ id: 10 })

    await updateResource({ ...resourceInput, resourceId: 1 }, 7, 2)

    expect(patchFindUniqueMock).toHaveBeenCalledWith({
      where: { id: 10 },
      select: { id: true }
    })
    expect(transactionPatchUpdateMock).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { resource_update_time: expect.any(Date) }
    })
    expect(recalcPatchTypeMock).toHaveBeenCalledWith(10, transactionClient)
    expect(enqueueSearchOutboxMock).toHaveBeenCalledWith(transactionClient, 10)
    expect(queueSearchSyncMock).toHaveBeenCalledWith(10)
  })

  it('目标 patch 不存在时在 S3 绑定前拒绝创建资源', async () => {
    patchFindUniqueMock.mockResolvedValue(null)
    resourceCountMock.mockResolvedValue(1)

    const result = await createPatchResource(
      {
        ...resourceInput,
        patchId: 20,
        links: [
          { storage: 's3', uploadToken: 'upload-token', code: '', password: '' }
        ]
      },
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(result).toBe('未找到该资源对应的 Galgame 信息, 请确认 Galgame 存在')
    expect(planTextModerationMock).not.toHaveBeenCalled()
    expect(bindUploadedResourceMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('提交者在途的审核任务已到上限时, 创建与更新都在 S3 绑定前拒绝', async () => {
    const limited = '您已有 10 条内容在等待审核, 请等审核完成后再提交'
    planTextModerationMock.mockResolvedValue(limited)
    patchFindUniqueMock.mockResolvedValue({
      id: 10,
      unique_id: 'patch-10',
      name: 'Game'
    })
    resourceCountMock.mockResolvedValue(1)
    resourceFindUniqueMock.mockResolvedValue({ ...storedResource, links: [] })
    const s3Links: (typeof resourceInput)['links'] = [
      { storage: 's3', uploadToken: 'upload-token', code: '', password: '' }
    ]

    await expect(
      createPatchResource(
        { ...resourceInput, links: s3Links },
        kunTestActor({ uid: 7, role: 2 })
      )
    ).resolves.toBe(limited)
    await expect(
      updateResource({ ...resourceInput, resourceId: 1, links: s3Links }, 7, 2)
    ).resolves.toBe(limited)

    expect(planTextModerationMock).toHaveBeenCalledTimes(2)
    expect(bindUploadedResourceMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('创建资源时使用已确认存在的 patch ID', async () => {
    patchFindUniqueMock.mockResolvedValue({
      id: 10,
      unique_id: 'patch-10',
      name: 'Game'
    })
    resourceCountMock.mockResolvedValue(1)

    await createPatchResource(resourceInput, kunTestActor({ uid: 7, role: 2 }))

    expect(transactionResourceCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ patch_id: 10 })
      })
    )
    expect(transactionPatchUpdateMock).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { resource_update_time: expect.any(Date) }
    })
    expect(recalcPatchTypeMock).toHaveBeenCalledWith(10, transactionClient)
    // 发布奖励与它的流水在同一个事务里, 流水排在余额语句之后
    expect(transactionUserUpdateMock.mock.calls).toEqual([
      [{ where: { id: 7 }, data: { moemoepoint: { increment: 3 } } }]
    ])
    expect(transactionLedgerCreateManyMock.mock.calls).toEqual([
      [{ data: [{ user_id: 7, delta: 3, reason: 'resource_publish' }] }]
    ])
    expect(transactionUserUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(
      transactionLedgerCreateManyMock.mock.invocationCallOrder[0]
    )
    expect(enqueueSearchOutboxMock).toHaveBeenCalledWith(transactionClient, 10)
    expect(queueSearchSyncMock).toHaveBeenCalledWith(10)
  })
})

// 前端拿发布 / 编辑的响应整条换进资源列表 (Resource.tsx), 所以响应要与列表的 GET 同一份
// 投影、同一个映射: 点赞数与访客的点赞状态取事务里这一行的真值, 不是占位值 (P04-01)
describe('发布与编辑的响应与资源 tab 列表同一份投影', () => {
  it('编辑: 点赞数与操作者的点赞状态取事务里这一行的值', async () => {
    resourceFindUniqueMock.mockResolvedValue({ ...storedResource, links: [] })
    patchFindUniqueMock.mockResolvedValue({ id: 10 })
    transactionResourceUpdateMock.mockResolvedValue({
      ...storedResource,
      _count: { like_by: 5 },
      like_by: [{ user_id: 7 }]
    })

    const result = await updateResource(
      { ...resourceInput, resourceId: 1 },
      7,
      2
    )

    expect(result).toMatchObject({
      likeCount: 5,
      isLike: true,
      user: { id: 7, resourceCount: 1 }
    })
    // 计数按资源自己的 patch 过滤, 点赞关系取操作者的
    expect(transactionResourceUpdateMock.mock.calls[0][0].include).toEqual(
      resourceViewerInclude(10, 7)
    )
  })

  it('发布: 与列表同一份 include, 新资源的点赞数为 0、未点赞', async () => {
    patchFindUniqueMock.mockResolvedValue({
      id: 10,
      unique_id: 'patch-10',
      name: 'Game'
    })
    resourceCountMock.mockResolvedValue(1)

    const result = await createPatchResource(
      resourceInput,
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(result).toMatchObject({
      likeCount: 0,
      isLike: false,
      uniqueId: 'patch-10',
      user: { id: 7, resourceCount: 1 }
    })
    expect(transactionResourceCreateMock.mock.calls[0][0].include).toEqual(
      resourceViewerInclude(10, 7)
    )
  })
})
