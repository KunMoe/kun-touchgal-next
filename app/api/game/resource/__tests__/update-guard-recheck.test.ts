import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'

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
  kickS3DeletionDrainMock,
  abandonBoundResourceObjectsMock,
  txState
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
  kickS3DeletionDrainMock: vi.fn(),
  abandonBoundResourceObjectsMock: vi.fn(),
  txState: { committed: false }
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
type LinkInput = UpdateInput['links'][number]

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

// 事务外预取的快照: 守卫初检与 S3 链接收集用它, 复检场景中恒为公开态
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

const expectNoWriteNoSideEffects = () => {
  expect(transactionResourceUpdateMock).not.toHaveBeenCalled()
  expect(enqueueTextModerationMock).not.toHaveBeenCalled()
  expect(recalcGameTypeMock).not.toHaveBeenCalled()
  expect(enqueueSearchOutboxMock).not.toHaveBeenCalled()
  expect(queueSearchSyncMock).not.toHaveBeenCalled()
  expect(invalidateGameContentCacheMock).not.toHaveBeenCalled()
  expect(invalidateGameResourceDetailCacheMock).not.toHaveBeenCalled()
  expect(invalidateResourceListCacheMock).not.toHaveBeenCalled()
  expect(invalidateUserPendingResourceCacheMock).not.toHaveBeenCalled()
  expect(kickS3DeletionDrainMock).not.toHaveBeenCalled()
}

// 被拦下的编辑必须提交: 已重绑对象的清理入队写在事务里, 回滚就丢了。返回的是同一句
// 文案, 入队的调用也照样发生过, 只有看事务是否提交才分得出来
const expectCleanupCommitted = () => {
  expect(txState.committed).toBe(true)
  expect(abandonBoundResourceObjectsMock).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.resetAllMocks()
  gameFindUniqueMock.mockResolvedValue({ id: 10 })
  transactionLinkFindManyMock.mockResolvedValue([])
  hasPendingModerationMock.mockResolvedValue(false)
  planTextModerationMock.mockResolvedValue(INTERCEPT)
  invalidateGameContentCacheMock.mockResolvedValue(undefined)
  recalcGameTypeMock.mockResolvedValue('game-10')
  txState.committed = false
  // 回调正常返回即提交, 抛出才回滚
  transactionMock.mockImplementation(
    async (callback: (client: typeof transactionClient) => unknown) => {
      const result = await callback(transactionClient)
      txState.committed = true
      return result
    }
  )
})

// 资源公开但其上还有在途的审核任务 (灰度以外): 作者此时再改, 送审快照就与实际内容
// 脱节, 也可能绕过尚未落地的人工裁决
describe('更新资源的事务外预检: 在途审核任务', () => {
  it('作者的资源有在途审核任务时禁止修改, 不进入预筛与事务', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    hasPendingModerationMock.mockResolvedValue(true)

    const result = await updateResource(buildInput(), 7, 1)

    expect(result).toBe('您发布的资源正在审核中, 暂时无法修改')
    expect(hasPendingModerationMock).toHaveBeenCalledWith('resource', {
      contentId: 1
    })
    expect(planTextModerationMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  // 管理员可以编辑待审核的资源, 在途任务不拦他
  it('管理员不查在途审核任务', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    hasPendingModerationMock.mockResolvedValue(true)
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'galgame'
    })
    transactionResourceUpdateMock.mockResolvedValue(buildUpdated())

    const result = await updateResource(buildInput(), 9, 3)

    expect(typeof result).not.toBe('string')
    expect(hasPendingModerationMock).not.toHaveBeenCalled()
  })
})

// 事务外守卫读的是快照, 与事务开始之间隔着 S3 绑定/预筛的秒级窗口;
// 锁下复检封死该窗口, 否则并发的管理员隐藏 (0→1) 会被预筛拦截写回
// 待审核 (3), AI 放行 (3→0) 即静默撤销管理员隐藏
describe('更新资源在行锁下复检守卫', () => {
  it('快照公开但锁下已被管理员隐藏, 拒绝写入', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    transactionResourceLockMock.mockResolvedValue({
      status: 1,
      section: 'galgame'
    })

    const result = await updateResource(buildInput(), 7, 1)

    expect(result).toBe('未找到该资源')
    expectNoWriteNoSideEffects()
  })

  it('隐藏复检对管理员同样生效', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    transactionResourceLockMock.mockResolvedValue({
      status: 1,
      section: 'galgame'
    })

    const result = await updateResource(buildInput(), 9, 3)

    expect(result).toBe('未找到该资源')
    expect(transactionResourceUpdateMock).not.toHaveBeenCalled()
  })

  it('快照公开但锁下已转待审核, 非特权作者被拒', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    transactionResourceLockMock.mockResolvedValue({
      status: 3,
      section: 'galgame'
    })

    const result = await updateResource(buildInput(), 7, 1)

    expect(result).toBe('您发布的资源正在审核中, 暂时无法修改')
    expectNoWriteNoSideEffects()
  })

  it('锁下待审核不拦管理员, 保持事务外守卫语义', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    transactionResourceLockMock.mockResolvedValue({
      status: 3,
      section: 'galgame'
    })
    transactionResourceUpdateMock.mockResolvedValue(buildUpdated({ status: 3 }))

    const result = await updateResource(buildInput(), 9, 3)

    expect(typeof result).not.toBe('string')
    // 内容写入照常发生 (这个文件里预筛默认拦截, 其后还有一条转待审核的写入)
    expect(transactionLinkCreateManyMock).toHaveBeenCalledTimes(1)
    expect(transactionResourceUpdateMock.mock.calls[0][0].data).toHaveProperty(
      'section'
    )
  })

  // 后台入口 (scope 'admin') 不走前台策略: 隐藏的资源在快照与行锁下都能改, 也不查在途任务
  it.each([1, 2, 3])(
    '后台入口: 快照与锁下都是 status=%i 也照常保存',
    async (status) => {
      resourceFindUniqueMock.mockResolvedValue(buildSnapshot({ status }))
      transactionResourceLockMock.mockResolvedValue({
        status,
        section: 'galgame'
      })
      transactionResourceUpdateMock.mockResolvedValue(buildUpdated({ status }))

      const result = await updateGameResource(
        buildInput(),
        kunTestActor({ uid: 9, role: 4 }),
        'admin'
      )

      expect(typeof result).not.toBe('string')
      expect(transactionResourceUpdateMock).toHaveBeenCalled()
      expect(hasPendingModerationMock).not.toHaveBeenCalled()
    }
  )

  it('后台入口: 锁下行已被删除时照样拒绝', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot({ status: 1 }))
    transactionResourceLockMock.mockResolvedValue(null)

    const result = await updateGameResource(
      buildInput(),
      kunTestActor({ uid: 9, role: 4 }),
      'admin'
    )

    expect(result).toBe('未找到该资源')
    expect(transactionResourceUpdateMock).not.toHaveBeenCalled()
  })

  it('快照公开但锁下已转人工审批, 非特权作者被拒', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    transactionResourceLockMock.mockResolvedValue({
      status: 2,
      section: 'galgame'
    })

    const result = await updateResource(buildInput(), 7, 1)

    expect(result).toBe('您发布的资源正在等待管理员审核, 暂时无法修改')
    expectNoWriteNoSideEffects()
  })

  it('行在窗口期被删除时返回业务错误而非抛错', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    transactionResourceLockMock.mockResolvedValue(null)

    const result = await updateResource(buildInput(), 7, 1)

    expect(result).toBe('未找到该资源')
    expectNoWriteNoSideEffects()
  })

  // 复检拦截时 bind 已完成 (对象复制到 finalKey, staging 与 token 已删):
  // 已重绑对象必须随本事务入队清理并提交, 否则成无 DB 引用的永久公开孤儿
  // 新上传对象存储的用例以创作者 (role 2) 在补丁分区提交: 这是允许新用对象存储的最低角色与分区
  it('复检拦截时已重绑的 s3 对象随本事务入队清理', async () => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({ section: 'patch' })
    )
    transactionResourceLockMock.mockResolvedValue({
      status: 1,
      section: 'patch'
    })
    bindUploadedResourceMock.mockResolvedValue({
      downloadLink: 'new-c',
      s3Key: 'new-k',
      size: 1
    })

    const input = buildInput({
      section: 'patch',
      links: [
        {
          storage: 's3',
          uploadToken: 'upload-token',
          code: '',
          password: ''
        }
      ]
    })
    const result = await updateResource(input, 7, 2)

    expect(result).toBe('未找到该资源')
    expect(transactionResourceUpdateMock).not.toHaveBeenCalled()
    expect(enqueueResourceLinkDeletionsMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      [{ s3Key: 'new-k' }]
    )
    expectCleanupCommitted()
  })

  it('待审核复检拦截同样入队清理已重绑对象', async () => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({ section: 'patch' })
    )
    transactionResourceLockMock.mockResolvedValue({
      status: 3,
      section: 'patch'
    })
    bindUploadedResourceMock.mockResolvedValue({
      downloadLink: 'new-c',
      s3Key: 'new-k',
      size: 1
    })

    const input = buildInput({
      section: 'patch',
      links: [
        {
          storage: 's3',
          uploadToken: 'upload-token',
          code: '',
          password: ''
        }
      ]
    })
    const result = await updateResource(input, 7, 2)

    expect(result).toBe('您发布的资源正在审核中, 暂时无法修改')
    expect(transactionResourceUpdateMock).not.toHaveBeenCalled()
    expect(enqueueResourceLinkDeletionsMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      [{ s3Key: 'new-k' }]
    )
    expectCleanupCommitted()
  })
})

// links diff 的事实源是行锁下重读的集合: 事务外快照与行锁之间的并发编辑是
// 先删后插、整体换行, 基于快照的 diff 会漏删并发重绑的新 s3 对象、
// 并把已入队删除的旧 key 复制回新行成悬空链接
describe('更新资源在行锁下重算 links diff', () => {
  it('S3 删除入队取锁下集合, 并发换行也被入队', async () => {
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot())
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'galgame'
    })
    // 并发编辑在快照后创建的行: 不在保留集合里, 即将随删除一并消失
    transactionLinkFindManyMock.mockResolvedValue([
      { id: 91, storage: 's3', content: 'cc', hash: 'hh', s3_key: 'kk' }
    ])
    transactionResourceUpdateMock.mockResolvedValue(buildUpdated())

    const result = await updateResource(buildInput(), 7, 1)

    expect(typeof result).not.toBe('string')
    expect(enqueueResourceLinkDeletionsMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      [{ s3Key: 'kk' }]
    )
  })

  it('保留型 s3 链接锁下已被并发重建, 返回冲突并清理本次重绑对象', async () => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({
        section: 'patch',
        links: [
          {
            id: 5,
            storage: 's3',
            content: 'old-c',
            hash: '',
            s3_key: 'old-k',
            size: '100MB',
            code: '',
            password: ''
          }
        ]
      })
    )
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'patch'
    })
    // 锁下集合已无 id=5: 并发编辑已先删后插、整体换行
    transactionLinkFindManyMock.mockResolvedValue([])
    bindUploadedResourceMock.mockResolvedValue({
      downloadLink: 'new-c',
      s3Key: 'new-k',
      size: 1
    })

    const input = buildInput({
      section: 'patch',
      links: [
        {
          storage: 's3',
          uploadToken: 'upload-token',
          code: '',
          password: ''
        },
        {
          id: 5,
          storage: 's3',
          code: '',
          password: ''
        }
      ]
    })
    const result = await updateResource(input, 7, 2)

    expect(result).toBe('该资源的链接已被修改, 请刷新后重试')
    expect(transactionResourceUpdateMock).not.toHaveBeenCalled()
    // 本次已重绑的新对象随本事务入队清理, 不留公开可达的孤儿
    expect(enqueueResourceLinkDeletionsMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      [{ s3Key: 'new-k' }]
    )
    expectCleanupCommitted()
  })
})

// 存储闸门在事务外的快照上判过一次 (赶在 S3 重绑之前), 行锁下以当前集合为准再判一次
describe('更新资源在行锁下复判存储闸门', () => {
  const touchgalLink = {
    id: 5,
    storage: 'touchgal',
    content: 'https://pan.example.com/official',
    hash: '',
    s3_key: '',
    size: '100MB',
    code: '',
    password: ''
  }
  const keptTouchgalLink: LinkInput = {
    id: 5,
    storage: 'touchgal',
    content: 'https://pan.example.com/official',
    size: '100MB',
    code: '',
    password: ''
  }
  const newS3Link: LinkInput = {
    storage: 's3',
    uploadToken: 'upload-token',
    code: '',
    password: ''
  }

  beforeEach(() => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({ section: 'patch', links: [touchgalLink] })
    )
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'patch'
    })
    bindUploadedResourceMock.mockResolvedValue({
      downloadLink: 'new-c',
      s3Key: 'new-k',
      size: 1
    })
    transactionResourceUpdateMock.mockResolvedValue(buildUpdated())
  })

  it('快照里的 TouchGal 链接锁下已被删掉: 带着旧 id 提交按新增判, 不重建, 已重绑的对象入队清理', async () => {
    // 超级管理员在快照之后删掉了这条链接
    transactionLinkFindManyMock.mockResolvedValue([])

    const result = await updateResource(
      buildInput({ section: 'patch', links: [keptTouchgalLink, newS3Link] }),
      9,
      3
    )

    expect(result).toBe('仅超级管理员可使用 TouchGal 资源盘')
    expect(transactionResourceUpdateMock).not.toHaveBeenCalled()
    expect(enqueueResourceLinkDeletionsMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      [{ s3Key: 'new-k' }]
    )
    expectCleanupCommitted()
  })

  it('锁下这条链接还在且没变: 照常保存', async () => {
    transactionLinkFindManyMock.mockResolvedValue([touchgalLink])

    const result = await updateResource(
      buildInput({ section: 'patch', links: [keptTouchgalLink, newS3Link] }),
      9,
      3
    )

    expect(typeof result).not.toBe('string')
    expect(transactionResourceUpdateMock).toHaveBeenCalled()
  })

  it('锁下这条链接被改过地址: 提交的仍是旧地址, 不再算原样带回', async () => {
    transactionLinkFindManyMock.mockResolvedValue([
      { ...touchgalLink, content: 'https://pan.example.com/replaced' }
    ])

    const result = await updateResource(
      buildInput({ section: 'patch', links: [keptTouchgalLink] }),
      9,
      3
    )

    expect(result).toBe('仅超级管理员可使用 TouchGal 资源盘')
    expect(transactionResourceUpdateMock).not.toHaveBeenCalled()
  })
})

// 预签名直传迁移前的历史 s3 链接: hash 列存 BLAKE3 校验码 (s3_key 已回填)。请求里没有 hash 这个字段,
// 沿用原文件只凭 id 表态, 库里的校验码、地址、对象 key 与大小都照锁下的行原样带过去
describe('更新资源保留历史 s3 链接', () => {
  const legacyLink = {
    id: 5,
    storage: 's3',
    content: 'legacy-c',
    hash: 'blake3-hash',
    s3_key: 'legacy-k',
    size: '100MB',
    code: '',
    password: ''
  }
  const legacyInputLink: LinkInput = {
    id: 5,
    storage: 's3',
    code: 'new-code',
    password: ''
  }

  beforeEach(() => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({ links: [legacyLink] })
    )
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'galgame'
    })
    transactionLinkFindManyMock.mockResolvedValue([legacyLink])
    transactionResourceUpdateMock.mockResolvedValue(buildUpdated())
  })

  it('只带 id 的对象存储链接是沿用原文件: 不走上传绑定, 校验码、地址、大小原样保留', async () => {
    const result = await updateResource(
      buildInput({ links: [legacyInputLink] }),
      7,
      1
    )

    expect(typeof result).not.toBe('string')
    expect(bindUploadedResourceMock).not.toHaveBeenCalled()
    const created = transactionLinkCreateManyMock.mock.calls[0][0].data
    expect(created).toEqual([
      {
        resource_id: 1,
        storage: 's3',
        content: 'legacy-c',
        hash: 'blake3-hash',
        s3_key: 'legacy-k',
        size: '100MB',
        code: 'new-code',
        password: '',
        sort_order: 0,
        download: 0
      }
    ])
    expect(enqueueResourceLinkDeletionsMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      []
    )
  })

  it('沿用原文件的行取锁下的值, 不取事务外快照的', async () => {
    transactionLinkFindManyMock.mockResolvedValue([
      {
        ...legacyLink,
        content: 'locked-c',
        s3_key: 'locked-k',
        hash: '',
        size: '7.000 MB',
        download: 4
      }
    ])

    await updateResource(buildInput({ links: [legacyInputLink] }), 7, 1)

    const created = transactionLinkCreateManyMock.mock.calls[0][0].data
    expect(created).toEqual([
      expect.objectContaining({
        content: 'locked-c',
        s3_key: 'locked-k',
        hash: '',
        size: '7.000 MB',
        download: 4
      })
    ])
  })

  // 换文件是一次新的上传: 以创作者 (role 2) 在补丁分区提交, 这是允许新用对象存储的最低
  // 角色与分区
  it('历史链接换新文件时按 uploadToken 绑定, 地址与大小取绑定的结果, 旧对象按它的 s3_key 入队删除', async () => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({ section: 'patch', links: [legacyLink] })
    )
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'patch'
    })
    bindUploadedResourceMock.mockResolvedValue({
      downloadLink: 'new-c',
      s3Key: 'new-k',
      size: 5 * 1024 * 1024
    })

    const result = await updateResource(
      buildInput({
        section: 'patch',
        links: [{ ...legacyInputLink, uploadToken: 'upload-token' }]
      }),
      7,
      2
    )

    expect(typeof result).not.toBe('string')
    expect(bindUploadedResourceMock).toHaveBeenCalledWith(10, 'upload-token', 7)
    const created = transactionLinkCreateManyMock.mock.calls[0][0].data
    expect(created).toEqual([
      expect.objectContaining({
        content: 'new-c',
        hash: '',
        s3_key: 'new-k',
        size: '5.000 MB'
      })
    ])
    expect(enqueueResourceLinkDeletionsMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      [{ s3Key: 'legacy-k' }]
    )
  })

  it('只带 id 却对不上库里对象存储行的链接不算沿用: 提示先上传', async () => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({ links: [{ ...legacyLink, storage: 'user' }] })
    )

    const result = await updateResource(
      buildInput({ links: [legacyInputLink] }),
      7,
      4
    )

    expect(result).toBe('请先上传资源文件')
    expect(bindUploadedResourceMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })
})

// 库里的 hash 列只存历史对象的校验码: 外链行上规则之前留下的值, 保存一次就清掉
describe('更新资源不把 hash 写到外链行上', () => {
  it('原样带回的外链, 落库的 hash 为空', async () => {
    const stored = {
      id: 5,
      storage: 'user',
      content: 'https://example.com',
      hash: 'left-over',
      s3_key: '',
      size: '100MB',
      code: '',
      password: ''
    }
    resourceFindUniqueMock.mockResolvedValue(buildSnapshot({ links: [stored] }))
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'galgame'
    })
    transactionLinkFindManyMock.mockResolvedValue([stored])
    transactionResourceUpdateMock.mockResolvedValue(buildUpdated())

    const [link] = buildInput().links
    await updateResource(buildInput({ links: [{ ...link, id: 5 }] }), 7, 1)

    const created = transactionLinkCreateManyMock.mock.calls[0][0].data
    expect(created).toEqual([
      expect.objectContaining({
        storage: 'user',
        content: 'https://example.com',
        hash: '',
        s3_key: ''
      })
    ])
  })
})

// 链接行按请求里的形态落库: 外链取用户填的, 被换掉的对象存储行连同它的对象一起走
describe('更新资源按链接形态落库', () => {
  const storedExternal = {
    id: 5,
    storage: 'user',
    content: 'https://example.com/old',
    hash: '',
    s3_key: '',
    size: '100MB',
    code: '',
    password: '',
    download: 9
  }
  const storedS3 = {
    ...storedExternal,
    storage: 's3',
    content: 'old-c',
    s3_key: 'old-k'
  }

  beforeEach(() => {
    transactionResourceLockMock.mockResolvedValue({
      status: 0,
      section: 'galgame'
    })
    transactionResourceUpdateMock.mockResolvedValue(buildUpdated())
  })

  it('改已有外链的地址与大小: 落库的是提交的新值, 下载数带过去', async () => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({ links: [storedExternal] })
    )
    transactionLinkFindManyMock.mockResolvedValue([storedExternal])

    await updateResource(
      buildInput({
        links: [
          {
            id: 5,
            storage: 'user',
            content: 'https://example.com/new',
            size: '2 GB',
            code: 'c0de',
            password: 'pw'
          }
        ]
      }),
      7,
      1
    )

    expect(transactionLinkCreateManyMock.mock.calls[0][0].data).toEqual([
      {
        resource_id: 1,
        storage: 'user',
        content: 'https://example.com/new',
        size: '2 GB',
        code: 'c0de',
        password: 'pw',
        hash: '',
        s3_key: '',
        sort_order: 0,
        download: 9
      }
    ])
    expect(enqueueResourceLinkDeletionsMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      []
    )
  })

  it('对象存储链接改成外链: 原对象入队删除, 新行不带对象 key', async () => {
    resourceFindUniqueMock.mockResolvedValue(
      buildSnapshot({ links: [storedS3] })
    )
    transactionLinkFindManyMock.mockResolvedValue([storedS3])

    const result = await updateResource(
      buildInput({
        links: [
          {
            id: 5,
            storage: 'user',
            content: 'https://example.com/new',
            size: '2 GB',
            code: '',
            password: ''
          }
        ]
      }),
      7,
      1
    )

    expect(typeof result).not.toBe('string')
    expect(bindUploadedResourceMock).not.toHaveBeenCalled()
    expect(transactionLinkCreateManyMock.mock.calls[0][0].data).toEqual([
      expect.objectContaining({
        storage: 'user',
        content: 'https://example.com/new',
        s3_key: '',
        hash: ''
      })
    ])
    expect(enqueueResourceLinkDeletionsMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      [{ s3Key: 'old-k' }]
    )
  })
})
