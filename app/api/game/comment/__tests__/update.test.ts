import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunModels } from '~/prisma/builder'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import { shapeOf } from '~/prisma/__tests__/support/queryShape'

const {
  findCommentMock,
  transactionMock,
  editCommentMock,
  renderMock,
  planTextModerationMock,
  hasPendingModerationMock,
  findWrittenMock,
  rootQueryMock
} = vi.hoisted(() => ({
  findCommentMock: vi.fn(),
  transactionMock: vi.fn(),
  editCommentMock: vi.fn(),
  renderMock: vi.fn(),
  planTextModerationMock: vi.fn(),
  hasPendingModerationMock: vi.fn(),
  findWrittenMock: vi.fn(),
  rootQueryMock: vi.fn()
}))

// 事务里只剩读回: 编辑命令之后按评论分页的投影读回这一行, 回复的回复再上溯求根
const transactionClient = {
  game_comment: { firstOrThrow: findWrittenMock },
  query: rootQueryMock
}

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_comment: { first: findCommentMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/render/renderKunMarkdown', () => ({
  renderKunMarkdownForWrite: renderMock
}))

vi.mock('~/server/moderation/submit', () => ({
  hasPendingModeration: hasPendingModerationMock,
  planTextModeration: planTextModerationMock
}))

// 锁行、行锁下复检守卫、写入、建任务与缓存失效由编辑命令自己的测试覆盖;
// 这里只看入口的预检、给命令的守卫与送审计划, 以及文案映射
vi.mock('~/server/content/comment/edit', () => ({
  editComment: editCommentMock
}))

import { commentSubject } from '~/server/moderation/subject'
import { updateComment } from '~/app/api/game/comment/update'
import { commentWriteSelect } from '~/app/api/game/comment/_dto'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

const stored = { id: 5, user_id: 7, content: 'before', status: 0 }
const input = { commentId: 5, content: 'after', isSpoiler: false }
const SKIP = { queue: false, intercept: false, dryRun: false }
const INTERCEPT = { queue: true, intercept: true, dryRun: false }

const txContext = expect.objectContaining({
  tx: kunTxDouble(transactionClient)
})

// 锁下通过守卫的那一行 (编辑命令的返回)
const lockedRow = {
  id: 5,
  user_id: 7,
  game_id: 10,
  resource_id: null,
  status: 0
}

const author = { id: 7, name: 'author', avatar: 'a.webp' }

// 编辑之后读回的那一行
const writtenRow = (overrides: Record<string, unknown> = {}) => ({
  id: 5,
  content: 'after',
  content_html: '<p>after</p>',
  content_html_version: 1,
  is_spoiler: false,
  status: 0,
  parent_id: null,
  user_id: 7,
  game_id: 10,
  created: new Date('2026-01-01T00:00:00.000Z'),
  updated: new Date('2026-01-02T00:00:00.000Z'),
  user: author,
  game: { unique_id: 'game-10' },
  like_by: { total: 2, mine: [] },
  parent: null,
  ...overrides
})

beforeEach(() => {
  vi.resetAllMocks()
  findCommentMock.mockResolvedValue(stored)
  hasPendingModerationMock.mockResolvedValue(false)
  renderMock.mockResolvedValue({ html: '<p>after</p>', version: 1 })
  planTextModerationMock.mockResolvedValue(SKIP)
  editCommentMock.mockResolvedValue({ row: lockedRow, skipped: undefined })
  findWrittenMock.mockResolvedValue(writtenRow())
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => unknown) =>
      callback(transactionClient)
  )
})

describe('updateComment 送审', () => {
  // 先发正常内容再改成违规即可绕过审核, 所以编辑必须把新旧正文都交给预筛
  it('把编辑前的正文作为 previous 交给预筛, 由预筛判定是否重审', async () => {
    const actor = kunTestActor({ uid: 7, role: 1 })
    await updateComment(input, actor)

    expect(planTextModerationMock).toHaveBeenCalledWith(
      commentSubject('after'),
      { actor, previous: commentSubject('before') }
    )
  })

  it('把预筛的结果原样交给编辑命令', async () => {
    planTextModerationMock.mockResolvedValue(INTERCEPT)

    await updateComment(input, kunTestActor({ uid: 7, role: 1 }))

    expect(editCommentMock.mock.calls[0][2].moderation).toBe(INTERCEPT)
  })

  it('渲染不出来的正文返回错误消息, 不进入预筛、不写库', async () => {
    renderMock.mockResolvedValue(
      '评论中的引用、列表、方括号等格式嵌套过多, 请精简后再提交'
    )

    expect(await updateComment(input, kunTestActor({ uid: 7, role: 1 }))).toBe(
      '评论中的引用、列表、方括号等格式嵌套过多, 请精简后再提交'
    )
    expect(renderMock).toHaveBeenCalledWith('comment', 'after')
    expect(planTextModerationMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('正文与派生 HTML、版本一起交给编辑命令', async () => {
    const result = await updateComment(input, kunTestActor({ uid: 7, role: 1 }))

    expect(editCommentMock).toHaveBeenCalledWith(txContext, 5, {
      guard: { statusIn: [0], ownerUid: 7 },
      data: {
        content: 'after',
        content_html: '<p>after</p>',
        content_html_version: 1,
        is_spoiler: false,
        edit: expect.any(String)
      },
      moderation: SKIP
    })
    expect(result).toMatchObject({
      content: '<p>after</p>',
      contentPreview: 'after'
    })
  })
})

// 前端拿编辑的响应整条换进评论树 (replaceComment), 所以它要与评论分页同形: 带作者、状态,
// 树里的位置按分页的语义由服务端算 (P02-04: 原先只回两个字段, 被拦截后界面仍按公开展示)
describe('updateComment 的响应与评论分页同一份投影', () => {
  it('读回时点赞关系取编辑者的; 响应带作者与点赞数', async () => {
    findWrittenMock.mockResolvedValue(
      writtenRow({ like_by: { total: 2, mine: [{ user_id: 9 }] } })
    )

    const result = await updateComment(input, kunTestActor({ uid: 9, role: 3 }))

    expect(findWrittenMock).toHaveBeenCalledWith({
      where: { id: 5 },
      ...shapeOf(kunModels.game_comment.with(commentWriteSelect(9)))
    })
    expect(result).toEqual({
      id: 5,
      uniqueId: 'game-10',
      content: '<p>after</p>',
      contentPreview: 'after',
      isLike: true,
      isSpoiler: false,
      status: 0,
      likeCount: 2,
      parentId: null,
      replyToId: null,
      userId: 7,
      gameId: 10,
      created: '2026-01-01T00:00:00.000Z',
      updated: '2026-01-02T00:00:00.000Z',
      reply: [],
      user: author,
      quotedContent: null,
      quotedUsername: null,
      replyToUser: null
    })
  })

  it('被审核拦截: 响应带读回的待审核状态', async () => {
    planTextModerationMock.mockResolvedValue(INTERCEPT)
    findWrittenMock.mockResolvedValue(writtenRow({ status: 1 }))

    const result = await updateComment(input, kunTestActor({ uid: 7, role: 1 }))

    expect(result).toMatchObject({ id: 5, status: 1 })
    expect(editCommentMock.mock.invocationCallOrder[0]).toBeLessThan(
      findWrittenMock.mock.invocationCallOrder[0]
    )
  })

  it('回复根评论: parentId 是根评论, 不标「回复了谁」, 不上溯', async () => {
    findWrittenMock.mockResolvedValue(
      writtenRow({
        parent_id: 3,
        parent: {
          id: 3,
          parent_id: null,
          game_id: 10,
          user: { ...author, id: 8 }
        }
      })
    )

    const result = await updateComment(input, kunTestActor({ uid: 7, role: 1 }))

    expect(result).toMatchObject({
      parentId: 3,
      replyToId: 3,
      replyToUser: null
    })
    expect(rootQueryMock).not.toHaveBeenCalled()
  })

  it('回复的回复: parentId 是上溯到的根评论, replyToUser 是直接父评论的作者', async () => {
    const parentAuthor = { id: 8, name: 'parent', avatar: 'p.webp' }
    findWrittenMock.mockResolvedValue(
      writtenRow({
        parent_id: 4,
        parent: { id: 4, parent_id: 3, game_id: 10, user: parentAuthor }
      })
    )
    rootQueryMock.mockResolvedValue([
      {
        id: 1,
        game_id: 10,
        parent_id: null,
        resource_id: null,
        created: new Date(0)
      }
    ])

    const result = await updateComment(input, kunTestActor({ uid: 7, role: 1 }))

    expect(result).toMatchObject({
      parentId: 1,
      replyToId: 4,
      replyToUser: parentAuthor
    })
    // 从父评论起、在这个游戏里上溯
    expect(rootQueryMock.mock.calls[0][0].values).toEqual([4, 10, 10])
  })

  it('锁下守卫未通过: 不读回', async () => {
    editCommentMock.mockResolvedValue({
      row: undefined,
      skipped: { id: 5, reason: 'gone' }
    })

    expect(await updateComment(input, kunTestActor({ uid: 7, role: 1 }))).toBe(
      '未找到该评论'
    )
    expect(findWrittenMock).not.toHaveBeenCalled()
  })
})

describe('updateComment 事务外预检', () => {
  it.each([
    ['评论不存在', null, 7, 1, '未找到该评论'],
    // 隐藏的评论仅后台可管理, 前端与不存在等同 (对管理员也一样)
    ['评论已隐藏', { ...stored, status: 2 }, 9, 3, '未找到该评论'],
    ['不是作者也不是管理员', stored, 8, 1, '您没有权限更改该评论'],
    [
      '作者改自己待审的评论',
      { ...stored, status: 1 },
      7,
      1,
      '您发布的评论正在审核中, 暂时无法修改'
    ]
  ] as const)('%s', async (_name, row, uid, role, message) => {
    findCommentMock.mockResolvedValue(row)

    expect(await updateComment(input, kunTestActor({ uid, role }))).toBe(
      message
    )
    expect(planTextModerationMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('审核中的评论禁止作者再次修改, 不进入预筛', async () => {
    hasPendingModerationMock.mockResolvedValue(true)

    expect(await updateComment(input, kunTestActor({ uid: 7, role: 1 }))).toBe(
      '您发布的评论正在审核中, 暂时无法修改'
    )
    expect(planTextModerationMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })
})

// 预检读的是快照; 同一组条件作为守卫交给编辑命令在行锁下再判一次
describe('updateComment 给编辑命令的守卫', () => {
  it('作者: 只能改自己公开的评论', async () => {
    await updateComment(input, kunTestActor({ uid: 7, role: 1 }))

    expect(editCommentMock.mock.calls[0][2].guard).toEqual({
      statusIn: [0],
      ownerUid: 7
    })
  })

  it('管理员: 可以改他人公开或待审的评论, 隐藏的不行', async () => {
    await updateComment(input, kunTestActor({ uid: 9, role: 3 }))

    expect(editCommentMock.mock.calls[0][2].guard).toEqual({ statusIn: [0, 1] })
  })

  it.each([
    // 快照之后被管理员隐藏: 这次编辑不会把它写回待审核
    [{ id: 5, reason: 'status', status: 2 }, '未找到该评论'],
    [
      { id: 5, reason: 'status', status: 1 },
      '您发布的评论正在审核中, 暂时无法修改'
    ],
    [{ id: 5, reason: 'gone' }, '未找到该评论'],
    [{ id: 5, reason: 'owner' }, '您没有权限更改该评论']
  ])('行锁下守卫未通过 %o → %s', async (skipped, message) => {
    editCommentMock.mockResolvedValue({ row: undefined, skipped })

    expect(await updateComment(input, kunTestActor({ uid: 7, role: 1 }))).toBe(
      message
    )
  })
})
