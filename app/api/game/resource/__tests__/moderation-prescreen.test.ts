import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  bindUploadedResourceMock,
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
  taskCountMock,
  taskUpdateManyMock,
  taskCreateMock,
  getModerationConfigMock,
  createMessageMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  bindUploadedResourceMock: vi.fn(),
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
  taskCountMock: vi.fn(),
  taskUpdateManyMock: vi.fn(),
  taskCreateMock: vi.fn(),
  getModerationConfigMock: vi.fn(),
  createMessageMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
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
  moderation_task: {
    updateAndCount: taskUpdateManyMock,
    create: taskCreateMock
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
    moderation_task: { count: taskCountMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/game/resource/_helper', () => ({
  bindUploadedResource: bindUploadedResourceMock,
  enqueueResourceLinkDeletions: vi.fn(),
  recalcGameType: vi.fn()
}))

vi.mock('~/server/resource/cache', () => ({
  invalidateResourceListCache: vi.fn()
}))

vi.mock('~/server/game/cache', () => ({
  invalidateGameContentCache: vi.fn().mockResolvedValue(undefined)
}))

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: vi.fn()
}))

vi.mock('~/server/resource/pendingResourceCache', () => ({
  invalidateUserPendingResourceCache: vi.fn()
}))

vi.mock('~/server/search/sync', () => ({
  enqueueSearchOutbox: vi.fn(),
  queueSearchSync: vi.fn()
}))

vi.mock('~/server/storage/s3Outbox', () => ({
  kickS3DeletionDrain: vi.fn()
}))

// 送审入口 (plan / enqueue) 走真实实现, 只替换它读的审核配置: 这里验证的正是
// 「调用点交出的主体 → 是否建任务、任务里有哪些段」这一整段
vi.mock('~/server/moderation/config', () => ({
  getModerationConfig: getModerationConfigMock
}))

vi.mock('~/server/message/message', () => ({
  createMessage: createMessageMock
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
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

type CreateInput = Parameters<typeof createGameResource>[0]

const externalLink = {
  storage: 'user',
  content: 'https://example.com/file',
  size: '1 MB',
  code: '',
  password: ''
} as const

const resourceInput: CreateInput = {
  gameId: 10,
  section: 'patch',
  name: '',
  note: '',
  type: ['patch'],
  language: ['zh-cn'],
  platform: ['windows'],
  emulatorType: [],
  modelName: '',
  links: [externalLink]
}

const storedResource = {
  id: 1,
  name: 'Resource',
  section: 'patch',
  type: resourceInput.type,
  language: resourceInput.language,
  note: 'Note',
  platform: resourceInput.platform,
  emulator_type: [],
  model_name: '',
  links: [],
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
  like_by: { total: 0, mine: [] }
}

beforeEach(() => {
  vi.clearAllMocks()
  transactionLinkFindManyMock.mockResolvedValue([])
  taskCountMock.mockResolvedValue(0)
  taskUpdateManyMock.mockResolvedValue(0)
  taskCreateMock.mockResolvedValue({ id: 1 })
  getModerationConfigMock.mockResolvedValue({ enabled: true, dryRun: false })
  gameFindUniqueMock.mockResolvedValue({
    id: 10,
    unique_id: 'game-10',
    name: 'Game'
  })
  resourceCountMock.mockResolvedValue(1)
  createMessageMock.mockResolvedValue({})
  invalidateUnreadMock.mockResolvedValue(undefined)
  transactionMock.mockImplementation(
    async (callback: (client: typeof transactionClient) => unknown) =>
      callback(transactionClient)
  )
  transactionResourceCreateMock.mockResolvedValue(storedResource)
  transactionResourceUpdateMock.mockResolvedValue(storedResource)
  transactionUserUpdateMock.mockResolvedValue({})
  transactionGameUpdateMock.mockResolvedValue({})
  // 行锁读回与快照一致的行以通过 update.ts 的锁下守卫复检, 维持既有用例语义
  transactionResourceLockMock.mockResolvedValue({ status: 0, section: 'patch' })
})

const createdTaskData = () => taskCreateMock.mock.calls[0][0].data

const LINK_SEGMENT = {
  label: '链接',
  kind: 'plain',
  value: externalLink.content
}
const SIZE_SEGMENT = { label: '大小', kind: 'plain', value: externalLink.size }
// game_resource_link 行: 与 externalLink 对应的库中快照
const storedExternalLink = {
  id: 3,
  storage: externalLink.storage,
  content: externalLink.content,
  code: '',
  password: '',
  hash: '',
  s3_key: '',
  size: externalLink.size,
  sort_order: 0,
  download: 0
}

describe('资源审核预筛选: 送审标题、介绍、模型型号与各条链接的自由文本', () => {
  // 链接文本、大小、提取码、解压码向所有访客展示, 与标题、介绍一样要过审 (X09-03)
  it('只有外链、标题介绍全空的资源也要送审', async () => {
    await createGameResource(resourceInput, kunTestActor({ uid: 7, role: 2 }))

    expect(createdTaskData().payload.segments).toEqual([
      LINK_SEGMENT,
      SIZE_SEGMENT
    ])
    expect(transactionResourceCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 3 })
      })
    )
  })

  // 外链的「大小」只要求以 MB / GB 结尾, 前面写什么都行, 所以要送审。新上传的对象存储链接
  // 没有这个口子: 地址与大小都由服务端按文件写, 请求里没有这两个字段
  it('只有新上传的对象存储链接、其余全空的资源没有用户填的文本: 不送审, 直接公开', async () => {
    bindUploadedResourceMock.mockResolvedValue({
      downloadLink: 'https://cdn.example/file',
      s3Key: 'patch/10/file',
      size: 3 * 1024 * 1024
    })

    await createGameResource(
      {
        ...resourceInput,
        links: [
          { storage: 's3', uploadToken: 'upload-token', code: '', password: '' }
        ]
      },
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(taskCreateMock).not.toHaveBeenCalled()
    expect(transactionResourceCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 0,
          links: {
            create: [
              expect.objectContaining({
                storage: 's3',
                content: 'https://cdn.example/file',
                s3_key: 'patch/10/file',
                size: '3.000 MB',
                hash: ''
              })
            ]
          }
        })
      })
    )
  })

  it('创建含标题的资源: 任务携带主体段与资源名, 资源进入待审核', async () => {
    await createGameResource(
      { ...resourceInput, name: 'Game v1' },
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(createdTaskData()).toMatchObject({
      content_type: 'resource',
      content_id: 1,
      game_id: 10,
      user_id: 7,
      dry_run: false,
      payload: {
        v: 2,
        segments: [
          { label: '标题', kind: 'plain', value: 'Game v1' },
          LINK_SEGMENT,
          SIZE_SEGMENT
        ],
        name: 'Resource'
      }
    })
    expect(transactionResourceCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 3 })
      })
    )
    // 被拦截的资源不触发计数: 写 resource_update_time 才第一次碰 game 行, 发奖励 (作者的
    // user 行) 要排在它之后 (真库复现在 server/db/__tests__/lockOrder.db.test.ts 的 R2)
    expect(transactionGameUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(
      transactionUserUpdateMock.mock.invocationCallOrder[0]
    )
  })

  it('标题、介绍、模型型号各成一段; 未选 AI 类型时模型型号不落库也不送审', async () => {
    await createGameResource(
      {
        ...resourceInput,
        name: 'Game v1',
        note: '**汉化**说明',
        type: ['ai'],
        modelName: 'GPT-4o'
      },
      kunTestActor({ uid: 7, role: 2 })
    )
    await createGameResource(
      { ...resourceInput, name: 'Game v1', modelName: 'GPT-4o' },
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(taskCreateMock.mock.calls[0][0].data.payload.segments).toEqual([
      { label: '标题', kind: 'plain', value: 'Game v1' },
      { label: '介绍', kind: 'markdown-standard', value: '**汉化**说明' },
      { label: '模型型号', kind: 'plain', value: 'GPT-4o' },
      LINK_SEGMENT,
      SIZE_SEGMENT
    ])
    expect(taskCreateMock.mock.calls[1][0].data.payload.segments).toEqual([
      { label: '标题', kind: 'plain', value: 'Game v1' },
      LINK_SEGMENT,
      SIZE_SEGMENT
    ])
  })

  it('多条链接的字段带序号; 站内存储的链接地址与大小不是用户输入, 不送审', async () => {
    bindUploadedResourceMock.mockResolvedValue({
      downloadLink: 'https://cdn.example/file',
      s3Key: 'patch/10/file',
      size: 1
    })

    await createGameResource(
      {
        ...resourceInput,
        links: [
          { ...externalLink, code: 'abcd', password: '解压码 touchgal' },
          {
            storage: 's3',
            uploadToken: 'upload-token',
            code: '',
            password: '加群 987654321 获取'
          }
        ]
      },
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(createdTaskData().payload.segments).toEqual([
      { label: '链接 1', kind: 'plain', value: externalLink.content },
      { ...SIZE_SEGMENT, label: '大小 1' },
      { label: '提取码 1', kind: 'plain', value: 'abcd' },
      { label: '解压码 1', kind: 'plain', value: '解压码 touchgal' },
      { label: '解压码 2', kind: 'plain', value: '加群 987654321 获取' }
    ])
  })

  it('超级管理员 (role 4) 创建资源不送审', async () => {
    await createGameResource(
      { ...resourceInput, name: 'Game v1' },
      kunTestActor({ uid: 7, role: 4 })
    )

    expect(getModerationConfigMock).not.toHaveBeenCalled()
    expect(taskCreateMock).not.toHaveBeenCalled()
  })

  // 后台入口曾以写死的角色 3 调这个用例: 审核开着且不是灰度时, 超级管理员在后台给别人的公开
  // 资源改一个字, 资源就被打成待审核、审核任务挂到原作者名下, 而同一个人从前台改是豁免的
  // (P05-01)。送审与否只看交进来的操作者, 两种范围结果相同。这里直接调用例; 后台包装把操作者
  // 原样转交给它, 由 app/api/admin/resource/__tests__/update.test.ts 钉住
  it.each(['admin', 'front'] as const)(
    '超级管理员 (role 4) 改别人资源的送审字段不送审: 不建任务、不改状态 (scope %s)',
    async (scope) => {
      resourceFindUniqueMock.mockResolvedValue(storedResource)

      const result = await updateGameResource(
        { ...resourceInput, resourceId: 1, name: 'Game v2' },
        kunTestActor({ uid: 99, role: 4 }),
        scope
      )

      expect(typeof result).not.toBe('string')
      expect(getModerationConfigMock).not.toHaveBeenCalled()
      expect(taskCreateMock).not.toHaveBeenCalled()
      // 只有内容更新这一条写入, 没有转待审核的那一条
      expect(transactionResourceUpdateMock).toHaveBeenCalledTimes(1)
      expect(
        transactionResourceUpdateMock.mock.calls[0][0].data
      ).not.toHaveProperty('status')
    }
  )

  // 旧实现只比较标题、介绍、型号: 先发正常资源再把链接改成引流地址, 连任务都不建
  it('只改链接也要重新送审, 资源转待审核', async () => {
    resourceFindUniqueMock.mockResolvedValue({
      ...storedResource,
      links: [storedExternalLink]
    })

    await updateResource(
      {
        ...resourceInput,
        resourceId: 1,
        name: storedResource.name,
        note: storedResource.note,
        links: [{ ...externalLink, content: 'https://evil.example/join' }]
      },
      7,
      2
    )

    expect(createdTaskData().payload.segments).toEqual([
      { label: '标题', kind: 'plain', value: 'Resource' },
      { label: '介绍', kind: 'markdown-standard', value: 'Note' },
      { label: '链接', kind: 'plain', value: 'https://evil.example/join' },
      SIZE_SEGMENT
    ])
    // 内容更新之后单独一条写入把资源转为待审核 (status 只在 server/content 里写)
    expect(
      transactionResourceUpdateMock.mock.calls[0][0].data
    ).not.toHaveProperty('status')
    expect(transactionResourceUpdateMock.mock.calls[1][0]).toEqual({
      where: { id: 1 },
      data: { status: 3 },
      select: { status: true }
    })
  })

  it.each([
    ['解压码', { password: '付费获取解压码' }],
    ['提取码', { code: '加群拿码' }],
    ['大小', { size: '加微信 vx123456789 代充 GB' }]
  ])('只改%s同样重新送审', async (_name, change) => {
    resourceFindUniqueMock.mockResolvedValue({
      ...storedResource,
      links: [storedExternalLink]
    })

    await updateResource(
      {
        ...resourceInput,
        resourceId: 1,
        name: storedResource.name,
        note: storedResource.note,
        links: [{ ...externalLink, ...change }]
      },
      7,
      2
    )

    expect(taskCreateMock).toHaveBeenCalledTimes(1)
    // 内容更新之后单独一条写入把资源转为待审核 (status 只在 server/content 里写)
    expect(
      transactionResourceUpdateMock.mock.calls[0][0].data
    ).not.toHaveProperty('status')
    expect(transactionResourceUpdateMock.mock.calls[1][0]).toEqual({
      where: { id: 1 },
      data: { status: 3 },
      select: { status: true }
    })
  })

  // 沿用原文件的对象存储链接, 请求里没有地址与大小: 送审主体里的大小取库里那一行的,
  // 与编辑前的主体对得上, 所以原样保存不算改了送审字段
  it('对象存储链接沿用原文件、其余不变: 不重新送审', async () => {
    const storedS3Link = {
      ...storedExternalLink,
      storage: 's3',
      content: 'https://cdn.example/patch/10/resource/seg/file.zip',
      s3_key: 'patch/10/resource/seg/file.zip',
      size: '12.345 MB'
    }
    resourceFindUniqueMock.mockResolvedValue({
      ...storedResource,
      links: [storedS3Link]
    })
    transactionLinkFindManyMock.mockResolvedValue([storedS3Link])

    const result = await updateResource(
      {
        ...resourceInput,
        resourceId: 1,
        name: storedResource.name,
        note: storedResource.note,
        links: [{ id: 3, storage: 's3', code: '', password: '' }]
      },
      7,
      2
    )

    expect(typeof result).not.toBe('string')
    expect(taskCreateMock).not.toHaveBeenCalled()
    expect(transactionResourceUpdateMock).toHaveBeenCalledTimes(1)
  })

  it('更新为非空标题时仍正常送审', async () => {
    resourceFindUniqueMock.mockResolvedValue(storedResource)

    await updateResource(
      { ...resourceInput, resourceId: 1, name: 'Game v2' },
      7,
      2
    )

    expect(createdTaskData()).toMatchObject({
      content_type: 'resource',
      content_id: 1,
      game_id: 10,
      user_id: 7,
      payload: {
        segments: [
          { label: '标题', kind: 'plain', value: 'Game v2' },
          LINK_SEGMENT,
          SIZE_SEGMENT
        ],
        name: 'Resource'
      }
    })
    // 内容更新之后单独一条写入把资源转为待审核 (status 只在 server/content 里写)
    expect(
      transactionResourceUpdateMock.mock.calls[0][0].data
    ).not.toHaveProperty('status')
    expect(transactionResourceUpdateMock.mock.calls[1][0]).toEqual({
      where: { id: 1 },
      data: { status: 3 },
      select: { status: true }
    })
  })

  it('送审字段与库中一致时不重审, 也不读审核配置; 只换外链的存储类型这类枚举值同理', async () => {
    resourceFindUniqueMock.mockResolvedValue({
      ...storedResource,
      links: [{ ...storedExternalLink, storage: 'touchgal' }]
    })

    await updateResource(
      {
        ...resourceInput,
        resourceId: 1,
        name: storedResource.name,
        note: storedResource.note,
        links: [{ ...externalLink, storage: 'user' }]
      },
      7,
      2
    )

    expect(getModerationConfigMock).not.toHaveBeenCalled()
    expect(taskCreateMock).not.toHaveBeenCalled()
    // 不拦截: 只有内容更新这一条写入, 没有转待审核的那一条
    expect(transactionResourceUpdateMock).toHaveBeenCalledTimes(1)
    expect(
      transactionResourceUpdateMock.mock.calls[0][0].data
    ).not.toHaveProperty('status')
  })
})

describe('首个资源人工审批通知', () => {
  it('首个资源提交后通知上传者并在写入后失效其未读缓存', async () => {
    resourceCountMock.mockResolvedValue(0)

    await createGameResource(
      { ...resourceInput, name: 'Game v1' },
      kunTestActor({ uid: 7, role: 2 })
    )

    // 首个资源走人工审批流, 不送 AI 审核
    expect(getModerationConfigMock).not.toHaveBeenCalled()
    expect(taskCreateMock).not.toHaveBeenCalled()
    expect(createMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'system',
        recipient_id: 7,
        // 落库的链接不带分区 (T55): 分区可以编辑, 资源页按 id 找它当前所在的分区
        link: '/game-10?tab=resources&resourceId=1'
      })
    )
    expect(invalidateUnreadMock).toHaveBeenCalledWith(7)
    expect(createMessageMock.mock.invocationCallOrder[0]).toBeLessThan(
      invalidateUnreadMock.mock.invocationCallOrder[0]
    )
  })

  it('非首个资源不发通知也不失效未读缓存', async () => {
    await createGameResource(
      { ...resourceInput, name: 'Game v1' },
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(createMessageMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  // resource.skipFirstApproval 的边界: 管理员 (role 3) 起首个资源不走人工审批 (status 2);
  // role 3 仍要过 AI 预筛 (进 status 3), 只有超级管理员免送审直接公开
  it.each([
    { role: 1, status: 2, notified: true },
    { role: 2, status: 2, notified: true },
    { role: 3, status: 3, notified: false },
    { role: 4, status: 0, notified: false }
  ] as const)(
    '首个资源: role $role 落库 status $status',
    async ({ role, status, notified }) => {
      resourceCountMock.mockResolvedValue(0)

      await createGameResource(
        {
          ...resourceInput,
          name: 'Game v1',
          links: [{ ...externalLink, storage: 'user' }]
        },
        kunTestActor({ uid: 7, role })
      )

      expect(transactionResourceCreateMock.mock.calls[0][0].data.status).toBe(
        status
      )
      if (notified) {
        expect(createMessageMock).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'system', recipient_id: 7 })
        )
      } else {
        expect(createMessageMock).not.toHaveBeenCalled()
      }
    }
  )
})

// 嵌套超出渲染预算的 markdown 详情页渲染不出来 (只能降级成纯文本), 所以落库前就拒绝;
// 拒绝要发生在预筛与 S3 绑定之前, 否则白建任务、白复制对象
describe('渲染不出来的资源介绍', () => {
  const note = `${'>'.repeat(300)} x`

  it('创建时被拒, 不预筛、不绑定、不写库', async () => {
    const result = await createGameResource(
      { ...resourceInput, note },
      kunTestActor({ uid: 7, role: 2 })
    )

    expect(result).toBe(
      '资源备注中的引用、列表、方括号等格式嵌套过多, 请精简后再提交'
    )
    expect(getModerationConfigMock).not.toHaveBeenCalled()
    expect(bindUploadedResourceMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('编辑时被拒, 不预筛、不绑定、不写库', async () => {
    resourceFindUniqueMock.mockResolvedValue(storedResource)

    const result = await updateResource(
      { ...resourceInput, resourceId: 1, note },
      7,
      2
    )

    expect(result).toBe(
      '资源备注中的引用、列表、方括号等格式嵌套过多, 请精简后再提交'
    )
    expect(getModerationConfigMock).not.toHaveBeenCalled()
    expect(bindUploadedResourceMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })
})
