import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'

const {
  kunParsePostBodyMock,
  verifyHeaderCookieMock,
  findReportMock,
  transactionMock,
  findRelatedReportsMock,
  deleteReportsMock,
  planCommentRemovalMock,
  executeCommentRemovalMock,
  planRatingRemovalMock,
  executeRatingRemovalMock,
  updateReportsMock,
  closeRelatedReportsMock,
  createMessagesMock,
  findCommentMock,
  findRatingMock,
  createLogMock,
  invalidateUnreadMock
} = vi.hoisted(() => ({
  kunParsePostBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  findReportMock: vi.fn(),
  transactionMock: vi.fn(),
  findRelatedReportsMock: vi.fn(),
  deleteReportsMock: vi.fn(),
  planCommentRemovalMock: vi.fn(),
  executeCommentRemovalMock: vi.fn(),
  planRatingRemovalMock: vi.fn(),
  executeRatingRemovalMock: vi.fn(),
  updateReportsMock: vi.fn(),
  closeRelatedReportsMock: vi.fn(),
  createMessagesMock: vi.fn(),
  findCommentMock: vi.fn(),
  findRatingMock: vi.fn(),
  createLogMock: vi.fn(),
  invalidateUnreadMock: vi.fn()
}))

const events: string[] = []
const transactionClient = {
  game_report: {
    all: findRelatedReportsMock,
    updateAndCount: updateReportsMock,
    updateAll: closeRelatedReportsMock,
    deleteAndCount: deleteReportsMock
  },
  user_message: { createAndCount: createMessagesMock },
  // 审计要记下被删内容的开头一段: 行锁下、删除之前读
  game_comment: { first: findCommentMock },
  game_rating: { first: findRatingMock },
  admin_log: { create: createLogMock }
}

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParsePostBody: kunParsePostBodyMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_report: { first: findReportMock },
    transaction: transactionMock
  })
)

// 删除的锁、清理顺序、统计重算与缓存失效由命令自己的测试覆盖; 这里只看入口怎么用它
vi.mock('~/server/content/comment/remove', () => ({
  planCommentRemoval: planCommentRemovalMock,
  executeCommentRemoval: executeCommentRemovalMock
}))

vi.mock('~/server/content/rating/remove', () => ({
  planRatingRemoval: planRatingRemovalMock,
  executeRatingRemoval: executeRatingRemovalMock
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))

import { POST } from '~/app/api/admin/report/handle/route'

const request = new Request('http://localhost/api/admin/report/handle', {
  method: 'POST'
}) as unknown as Parameters<typeof POST>[0]

const ratingReport = {
  id: 1,
  status: 0,
  target_type: 'rating',
  reason: 'spam',
  sender_id: 7,
  comment_id: null,
  rating_id: 5
}
const commentReport = {
  ...ratingReport,
  target_type: 'comment',
  comment_id: 5,
  rating_id: null
}

const handledData = expect.objectContaining({ status: 2, handler_id: 99 })
const txContext = expect.objectContaining({
  tx: kunTxDouble(transactionClient)
})

// 断言一组 mock 的首次 (或指定次) 调用按给定先后发生
const expectInOrder = (calls: number[]) =>
  expect(calls).toEqual([...calls].sort((a, b) => a - b))

beforeEach(() => {
  vi.clearAllMocks()
  events.length = 0
  kunParsePostBodyMock.mockResolvedValue({
    reportId: 1,
    action: 'delete',
    content: ''
  })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99, role: 4, name: 'root' })
  findReportMock.mockResolvedValue(ratingReport)
  // 本条举报在认领时已转为已处理, 「同目标的其余未处理举报」里不含它
  findRelatedReportsMock.mockResolvedValue([])
  updateReportsMock.mockResolvedValue(1)
  // 其余举报的结案缺省全部命中: 原样返回被结案的行
  closeRelatedReportsMock.mockImplementation(
    async () => findRelatedReportsMock.mock.results.at(-1)?.value
  )
  deleteReportsMock.mockResolvedValue(0)
  createMessagesMock.mockResolvedValue(1)
  findCommentMock.mockResolvedValue({ content: '评论正文' })
  findRatingMock.mockResolvedValue({ short_summary: '简评正文' })
  createLogMock.mockResolvedValue({})
  planCommentRemovalMock.mockResolvedValue({
    roots: [{ id: 5, user_id: 8, game_id: 10, status: 0 }],
    skipped: [],
    subtree: [{ id: 5 }, { id: 6 }, { id: 7 }]
  })
  executeCommentRemovalMock.mockResolvedValue({ deletedIds: [5, 6, 7] })
  planRatingRemovalMock.mockResolvedValue({
    rows: [{ id: 5, user_id: 8, game_id: 10, status: 0 }],
    skipped: []
  })
  executeRatingRemovalMock.mockResolvedValue({ deletedIds: [5] })
  invalidateUnreadMock.mockImplementation(async (uid: number) => {
    events.push(`invalidate-unread:${uid}`)
  })
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) => {
      events.push('transaction-start')
      const result = await callback(transactionClient)
      events.push('transaction-commit')
      return result
    }
  )
})

describe('POST /api/admin/report/handle 删除评价', () => {
  // 锁序「内容行 → 举报行」: 删除内容会把举报的目标 id 级联置空, 先碰举报行
  // 再等内容行会与它反序
  it('locks the rating, claims the report, deletes, then cleans orphaned reports', async () => {
    const response = await POST(request)

    await expect(response.json()).resolves.toEqual({})
    // 后台处理举报不设守卫
    expect(planRatingRemovalMock).toHaveBeenCalledWith(txContext, [5])
    expect(updateReportsMock.mock.calls[0][0]).toEqual({
      where: { id: 1, status: 0 },
      data: handledData
    })
    // 孤儿举报由本入口在结案之后清, 不让删除命令内联清理
    expect(executeRatingRemovalMock).toHaveBeenCalledWith(
      txContext,
      await planRatingRemovalMock.mock.results[0].value,
      { orphanReports: 'caller' }
    )
    // 收集窗口内新提交的举报被级联置空: 待已收集的举报转为历史后, 按 NULL 目标
    // 兜底清理 (先兜底会误删仍处 pending 的已收集举报)
    expect(deleteReportsMock).toHaveBeenCalledWith({
      where: { target_type: 'rating', status: 0, rating_id: null }
    })
    expectInOrder([
      planRatingRemovalMock.mock.invocationCallOrder[0],
      updateReportsMock.mock.invocationCallOrder[0],
      findRelatedReportsMock.mock.invocationCallOrder[0],
      executeRatingRemovalMock.mock.invocationCallOrder[0],
      deleteReportsMock.mock.invocationCallOrder[0],
      createMessagesMock.mock.invocationCallOrder[0]
    ])
    expect(planCommentRemovalMock).not.toHaveBeenCalled()
    // 举报人未读缓存须在提交后失效 (L-01): 事务内失效会被并发读回填旧值
    expect(events).toEqual([
      'transaction-start',
      'transaction-commit',
      'invalidate-unread:7'
    ])
  })

  // 两个管理员同时处理同一条举报: 后到的一方认领落空, 整个事务回滚
  it('rejects a report that was handled between the read and the claim', async () => {
    updateReportsMock.mockResolvedValue(0)

    const response = await POST(request)

    await expect(response.json()).resolves.toBe('该举报已被处理')
    expect(events).toEqual(['transaction-start'])
    expect(executeRatingRemovalMock).not.toHaveBeenCalled()
    expect(createMessagesMock).not.toHaveBeenCalled()
    expect(createLogMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  it('closes the other pending reports on the same rating without overwriting handled ones', async () => {
    findRelatedReportsMock.mockResolvedValue([
      { id: 2, sender_id: 8, reason: 'abuse' }
    ])

    const response = await POST(request)

    await expect(response.json()).resolves.toEqual({})
    expect(findRelatedReportsMock).toHaveBeenCalledWith({
      where: { status: 0, target_type: 'rating', rating_id: 5 },
      select: { id: true, sender_id: true, reason: true }
    })
    expect(closeRelatedReportsMock).toHaveBeenCalledWith({
      where: { id: { in: [2] }, status: 0 },
      data: handledData,
      select: { sender_id: true, reason: true }
    })
    // 其余举报结案之后才清孤儿
    expectInOrder([
      executeRatingRemovalMock.mock.invocationCallOrder[0],
      closeRelatedReportsMock.mock.invocationCallOrder[0],
      deleteReportsMock.mock.invocationCallOrder[0]
    ])
    expect(invalidateUnreadMock.mock.calls.map((call) => call[0])).toEqual([
      7, 8
    ])
  })
})

describe('POST /api/admin/report/handle 删除评论', () => {
  beforeEach(() => {
    findReportMock.mockResolvedValue(commentReport)
  })

  it('handles pending reports across the reply subtree when deleting a comment', async () => {
    findRelatedReportsMock.mockResolvedValue([
      { id: 2, sender_id: 8, reason: 'reply spam' }
    ])

    const response = await POST(request)

    await expect(response.json()).resolves.toEqual({})
    // 先锁评论行并收集整棵回复子树
    expect(planCommentRemovalMock).toHaveBeenCalledWith(txContext, [5])
    expect(updateReportsMock.mock.calls[0][0]).toEqual({
      where: { id: 1, status: 0 },
      data: handledData
    })
    // 删除 comment 会级联整棵回复子树, pending 举报须按子树全部 id 匹配,
    // 否则子树举报因 ON DELETE SET NULL 变成永远待处理的孤儿
    expect(findRelatedReportsMock).toHaveBeenCalledWith({
      where: {
        status: 0,
        target_type: 'comment',
        comment_id: { in: [5, 6, 7] }
      },
      select: { id: true, sender_id: true, reason: true }
    })
    expect(executeCommentRemovalMock).toHaveBeenCalledWith(
      txContext,
      await planCommentRemovalMock.mock.results[0].value,
      { orphanReports: 'caller' }
    )
    // 其余举报带着 status 条件结案, 不覆盖别人已写下的结案记录
    expect(closeRelatedReportsMock).toHaveBeenCalledWith({
      where: { id: { in: [2] }, status: 0 },
      data: handledData,
      select: { sender_id: true, reason: true }
    })
    expect(deleteReportsMock).toHaveBeenCalledWith({
      where: { target_type: 'comment', status: 0, comment_id: null }
    })
    // 举报的收集必须发生在删除之前: 删除触发 ON DELETE SET NULL, 之后按
    // comment_id 收集会漏掉一切
    expectInOrder([
      planCommentRemovalMock.mock.invocationCallOrder[0],
      updateReportsMock.mock.invocationCallOrder[0],
      findRelatedReportsMock.mock.invocationCallOrder[0],
      executeCommentRemovalMock.mock.invocationCallOrder[0],
      closeRelatedReportsMock.mock.invocationCallOrder[0],
      deleteReportsMock.mock.invocationCallOrder[0]
    ])
    // 被处理的举报人各收一条通知: 本条举报的 7 与子树举报的 8
    const messageRows = createMessagesMock.mock.calls[0][0].data
    expect(
      messageRows.map((row: { recipient_id: number }) => row.recipient_id)
    ).toEqual([7, 8])
    expect(messageRows[1].content).toContain('举报原因：reply spam')
    expect(invalidateUnreadMock.mock.calls.map((call) => call[0])).toEqual([
      7, 8
    ])
    expect(planRatingRemovalMock).not.toHaveBeenCalled()
  })

  // A 处理根评论的举报并删除, 同时 B 处理了回复上的举报 (比如驳回)。A 收集时那条举报
  // 还未处理, 结案时已被 B 抢先: A 不能再给它的举报人发「您的举报已处理」
  it('does not notify the reporter of a related report someone else closed in between', async () => {
    findRelatedReportsMock.mockResolvedValue([
      { id: 2, sender_id: 8, reason: 'reply spam' },
      { id: 3, sender_id: 9, reason: 'also spam' }
    ])
    // 只有 3 在结案时仍未处理
    closeRelatedReportsMock.mockResolvedValue([
      { sender_id: 9, reason: 'also spam' }
    ])

    const response = await POST(request)

    await expect(response.json()).resolves.toEqual({})
    const messageRows = createMessagesMock.mock.calls[0][0].data
    expect(
      messageRows.map((row: { recipient_id: number }) => row.recipient_id)
    ).toEqual([7, 9])
    expect(invalidateUnreadMock.mock.calls.map((call) => call[0])).toEqual([
      7, 9
    ])
  })

  it('does not lock or collect a comment subtree when rejecting a comment report', async () => {
    kunParsePostBodyMock.mockResolvedValue({
      reportId: 1,
      action: 'reject',
      content: ''
    })

    const response = await POST(request)

    await expect(response.json()).resolves.toEqual({})
    // 驳回不删除评论, 子树举报的目标仍然存在, 只处理同目标的举报
    expect(planCommentRemovalMock).not.toHaveBeenCalled()
    expect(executeCommentRemovalMock).not.toHaveBeenCalled()
    // 未删除内容 → 不产生孤儿, 不做兜底清理
    expect(deleteReportsMock).not.toHaveBeenCalled()
    expect(updateReportsMock.mock.calls[0][0]).toEqual({
      where: { id: 1, status: 0 },
      data: expect.objectContaining({ status: 3, handler_reply: '已驳回' })
    })
    expect(findRelatedReportsMock).toHaveBeenCalledWith({
      where: { status: 0, target_type: 'comment', comment_id: { in: [5] } },
      select: { id: true, sender_id: true, reason: true }
    })
    expect(createMessagesMock.mock.calls[0][0].data).toEqual([
      expect.objectContaining({
        recipient_id: 7,
        content: '您的举报已驳回\n\n举报原因：spam\n驳回回复：已驳回'
      })
    ])
  })
})

describe('POST /api/admin/report/handle 事务外预检', () => {
  it('skips notifications and unread invalidation when the report is already handled', async () => {
    findReportMock.mockResolvedValue({ ...ratingReport, status: 2 })

    const response = await POST(request)

    await expect(response.json()).resolves.toBe('该举报已被处理')
    expect(transactionMock).not.toHaveBeenCalled()
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  // 目标内容已被别处删除 (举报的目标 id 被级联置空): 只结案这一条, 不再删除
  it('only closes the report when its target is already gone', async () => {
    findReportMock.mockResolvedValue({ ...ratingReport, rating_id: null })

    const response = await POST(request)

    await expect(response.json()).resolves.toEqual({})
    expect(planRatingRemovalMock).not.toHaveBeenCalled()
    expect(findRelatedReportsMock).not.toHaveBeenCalled()
    expect(deleteReportsMock).not.toHaveBeenCalled()
    expect(updateReportsMock).toHaveBeenCalledTimes(1)
    expect(closeRelatedReportsMock).not.toHaveBeenCalled()
  })
})

// 举报行上只有处理人、时间与回复, 删除之后目标 id 还会被级联置空: 删的是哪条内容、一并结案了
// 几条, 只有审计里查得到。审计写在事务客户端上, 与结案、删除、通知一起提交
describe('POST /api/admin/report/handle 审计', () => {
  const loggedContent = () =>
    (createLogMock.mock.calls[0][0] as { data: { content: string } }).data
      .content

  it('删除评价: 记下操作者、举报、被删的评价与它的开头一段', async () => {
    findRelatedReportsMock.mockResolvedValue([
      { id: 2, sender_id: 8, reason: 'abuse' }
    ])
    kunParsePostBodyMock.mockResolvedValue({
      reportId: 1,
      action: 'delete',
      content: '违规内容'
    })

    await POST(request)

    expect(createLogMock.mock.calls).toEqual([
      [
        {
          data: {
            type: 'update',
            user_id: 99,
            actor_name: 'root',
            content: [
              '管理员 root 处理了举报 (ID: 1, 类型: 评价, 目标 ID: 5), 同一目标另有 1 条举报一并结案',
              '处理回复: 违规内容',
              '已删除评价 (ID: 5, 作者 ID: 8, 游戏 ID: 10)',
              '内容开头: 简评正文'
            ].join('\n')
          }
        }
      ]
    ])
    // 开头一段在删除之前读
    expectInOrder([
      findRatingMock.mock.invocationCallOrder[0],
      executeRatingRemovalMock.mock.invocationCallOrder[0],
      createLogMock.mock.invocationCallOrder[0]
    ])
    expect(findCommentMock).not.toHaveBeenCalled()
  })

  it('删除评论: 另记连同回复删了几条, 开头一段按码点截到 100', async () => {
    findReportMock.mockResolvedValue(commentReport)
    findCommentMock.mockResolvedValue({ content: '鲲'.repeat(99) + '😀尾巴' })

    await POST(request)

    expect(loggedContent()).toBe(
      [
        '管理员 root 处理了举报 (ID: 1, 类型: 评论, 目标 ID: 5), 同一目标另有 0 条举报一并结案',
        '处理回复: 已处理',
        '已删除评论 (ID: 5, 作者 ID: 8, 游戏 ID: 10), 连同回复共 3 条',
        `内容开头: ${'鲲'.repeat(99)}😀`
      ].join('\n')
    )
    expect(findCommentMock).toHaveBeenCalledWith({
      where: { id: 5 },
      select: { content: true }
    })
  })

  it('驳回: 不读内容, 不记删除', async () => {
    kunParsePostBodyMock.mockResolvedValue({
      reportId: 1,
      action: 'reject',
      content: ''
    })

    await POST(request)

    expect(loggedContent()).toBe(
      '管理员 root 驳回了举报 (ID: 1, 类型: 评价, 目标 ID: 5), 同一目标另有 0 条举报一并结案\n驳回回复: 已驳回'
    )
    expect(findRatingMock).not.toHaveBeenCalled()
    expect(findCommentMock).not.toHaveBeenCalled()
  })

  it('目标在举报行上已被置空: 记成没有执行删除', async () => {
    findReportMock.mockResolvedValue({ ...ratingReport, rating_id: null })

    await POST(request)

    expect(loggedContent()).toBe(
      '管理员 root 处理了举报 (ID: 1, 类型: 评价, 目标 ID: 已不存在), 同一目标另有 0 条举报一并结案\n处理回复: 已处理\n目标内容已不存在, 没有执行删除'
    )
  })

  // 预检之后、行锁之前被别人删掉: 计划里没有行, 审计不能记成「已删除」
  it('目标在行锁下已经不在: 不读内容, 记成没有执行删除', async () => {
    planRatingRemovalMock.mockResolvedValue({ rows: [], skipped: [] })

    await POST(request)

    expect(loggedContent()).toContain('目标内容已不存在, 没有执行删除')
    expect(loggedContent()).not.toContain('已删除评价')
    expect(findRatingMock).not.toHaveBeenCalled()
  })

  it('审计写不进去: 异常原样抛出 (结案与删除随事务回滚), 不失效未读缓存', async () => {
    createLogMock.mockRejectedValue(new Error('insert failed'))

    await expect(POST(request)).rejects.toThrow('insert failed')
    expect(events).toEqual(['transaction-start'])
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })
})
