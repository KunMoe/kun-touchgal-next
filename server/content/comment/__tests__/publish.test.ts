import { beforeEach, describe, expect, it, vi } from 'vitest'

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)
const { invalidateUnreadMock, reserveAbuseBudgetMock } = vi.hoisted(() => ({
  invalidateUnreadMock: vi.fn(),
  reserveAbuseBudgetMock: vi.fn()
}))

vi.mock('~/prisma/index', () => rec.module)
vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: invalidateUnreadMock
}))
vi.mock('~/server/abuse/budget', () => ({
  reserveAbuseBudget: reserveAbuseBudgetMock
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'
import { KUN_MARKDOWN_PROFILES } from '~/server/render/profiles'
import {
  onCommentPublished,
  planCommentNotifications
} from '~/server/content/comment/publish'
import type { CommentNotificationSubject } from '~/server/content/comment/publish'

const subject = (
  overrides: Partial<CommentNotificationSubject> = {}
): CommentNotificationSubject => ({
  id: 11,
  content: 'comment',
  text: 'comment',
  authorId: 7,
  authorName: 'kun',
  patchName: '游戏名',
  patchUniqueId: 'patch-10',
  resourceId: null,
  parent: null,
  resourceOwnerId: null,
  ...overrides
})

// 三类通知的文案在这里逐字钉住: 它们曾在 create.ts 与 apply.ts 各有一份,
// 靠注释要求「逐字一致」
describe('planCommentNotifications', () => {
  it('回复通知父评论作者, 引用父评论显示文本的前 107 字', () => {
    expect(
      planCommentNotifications(
        subject({ parent: { authorId: 9, text: 'p'.repeat(200) } })
      )
    ).toEqual([
      {
        type: 'comment',
        content: `回复了您的评论：${'p'.repeat(107)}`,
        sender_id: 7,
        recipient_id: 9,
        link: '/patch-10?tab=comments&commentId=11'
      }
    ])
  })

  it('资源的一级评论通知上传者, 引用评论显示文本的前 107 字, 深链到资源页', () => {
    expect(
      planCommentNotifications(
        subject({
          text: 'c'.repeat(200),
          resourceId: 5,
          resourceOwnerId: 3
        })
      )
    ).toEqual([
      {
        type: 'comment',
        content: `评论了您发布的资源：${'c'.repeat(107)}`,
        sender_id: 7,
        recipient_id: 3,
        link: '/patch-10/resource/5?commentId=11'
      }
    ])
  })

  it('资源评论的回复只通知父评论作者, 不通知上传者', () => {
    expect(
      planCommentNotifications(
        subject({
          resourceId: 42,
          resourceOwnerId: 3,
          parent: { authorId: 9, text: 'parent' }
        })
      )
    ).toEqual([
      {
        type: 'comment',
        content: '回复了您的评论：parent',
        sender_id: 7,
        recipient_id: 9,
        link: '/patch-10/resource/42?commentId=11'
      }
    ])
  })

  it('提及通知带评论者与游戏名, 正文取显示文本的前 50 字; 收件人从原文认', () => {
    const [mention] = planCommentNotifications(
      subject({
        content: `[@a](/user/5/comment) ${'字'.repeat(80)}`,
        text: `@a ${'字'.repeat(80)}`
      })
    )

    expect(mention).toEqual({
      type: 'mention',
      content: `kun 在「游戏名」的评论区提到了您\n@a ${'字'.repeat(47)}`,
      sender_id: 7,
      recipient_id: 5,
      link: '/patch-10?tab=comments&commentId=11'
    })
  })

  it('同一评论重复提及同一用户只通知一次, 不通知自己', () => {
    const planned = planCommentNotifications(
      subject({
        content:
          '[@a](/user/5/comment) 再喊一次 [@a](/user/5/comment) [@me](/user/7/comment)'
      })
    )

    expect(planned.map((item) => [item.type, item.recipient_id])).toEqual([
      ['mention', 5]
    ])
  })

  it('回复自己的评论、评论自己上传的资源都不通知', () => {
    expect(
      planCommentNotifications(
        subject({ parent: { authorId: 7, text: 'parent' } })
      )
    ).toEqual([])
    expect(
      planCommentNotifications(subject({ resourceId: 5, resourceOwnerId: 7 }))
    ).toEqual([])
  })

  it('被回复的人同时被提及时两类通知各发一条', () => {
    const planned = planCommentNotifications(
      subject({
        content: '[@p](/user/9/comment) 你好',
        parent: { authorId: 9, text: 'parent' }
      })
    )

    expect(planned.map((item) => [item.type, item.recipient_id])).toEqual([
      ['comment', 9],
      ['mention', 9]
    ])
  })

  it('摘要按码点截断, 不劈开 emoji', () => {
    const [reply] = planCommentNotifications(
      subject({ parent: { authorId: 9, text: `${'p'.repeat(106)}😀尾` } })
    )
    const [mention] = planCommentNotifications(
      subject({
        content: '[@a](/user/5/comment)',
        text: `${'m'.repeat(49)}😀尾`
      })
    )

    expect(reply.content).toBe(`回复了您的评论：${'p'.repeat(106)}😀`)
    expect(mention.content).toBe(
      `kun 在「游戏名」的评论区提到了您\n${'m'.repeat(49)}😀`
    )
  })
})

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 11,
  content: 'comment',
  user_id: 7,
  resource_id: null,
  patch: { name: '游戏名', unique_id: 'patch-10' },
  user: { name: 'kun', role: 1 },
  parent: null,
  resource: null,
  ...overrides
})

const outsideLabels = () => rec.outside.map((item) => item.label)
const created = () =>
  rec.outside
    .filter((item) => item.label === 'user_message.createMany')
    .map((item) => (item.args as { data: unknown[] }).data)

beforeEach(() => {
  rec.reset()
  vi.resetAllMocks()
  rec.on('user.findMany', (args: { where: { id: { in: number[] } } }) =>
    args.where.id.in.map((id) => ({ id }))
  )
  rec.on('user_message.findMany', [])
  reserveAbuseBudgetMock.mockResolvedValue(null)
})

describe('onCommentPublished', () => {
  it('评论已不存在时什么都不做', async () => {
    rec.on('patch_comment.findUnique', null)

    await onCommentPublished(11)

    expect(outsideLabels()).toEqual(['patch_comment.findUnique'])
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  it('没有要通知的人时不查重也不写入', async () => {
    rec.on('patch_comment.findUnique', row())

    await onCommentPublished(11)

    expect(outsideLabels()).toEqual(['patch_comment.findUnique'])
  })

  it('写入通知后才失效收件人的未读缓存, 每人一次', async () => {
    rec.on(
      'patch_comment.findUnique',
      row({
        content: '[@p](/user/9/comment) 你好',
        parent: { user_id: 9, content: 'parent' }
      })
    )
    const order: string[] = []
    rec.on('user_message.createMany', () => {
      order.push('createMany')
      return { count: 2 }
    })
    invalidateUnreadMock.mockImplementation(async (uid: number) => {
      order.push(`invalidate:${uid}`)
    })

    await onCommentPublished(11)

    expect(created()).toEqual([
      [
        expect.objectContaining({ type: 'comment', recipient_id: 9 }),
        expect.objectContaining({ type: 'mention', recipient_id: 9 })
      ]
    ])
    expect(order).toEqual(['createMany', 'invalidate:9'])
  })

  // 通知里引用读者在页面上看到的文字: 落库 HTML 可信就从它投影, 版本落后的退回原文
  it('通知正文取评论与父评论落库 HTML 的显示文本', async () => {
    const version = KUN_MARKDOWN_PROFILES.comment.version
    rec.on(
      'patch_comment.findUnique',
      row({
        content: '[@a](/user/5/comment) 看 <https://a.example>',
        content_html:
          '<p><a href="/user/5/comment">@a</a> 看 <a href="https://a.example">https://a.example</a></p>',
        content_html_version: version,
        parent: {
          user_id: 9,
          content: '**父评论**',
          content_html: '<p><strong>父评论</strong></p>',
          content_html_version: version
        }
      })
    )

    await onCommentPublished(11)

    const select = (
      rec.outside.find((item) => item.label === 'patch_comment.findUnique')
        ?.args as { select: Record<string, unknown> }
    ).select
    expect(select).toMatchObject({
      content_html: true,
      content_html_version: true,
      parent: { select: { content_html: true, content_html_version: true } }
    })
    expect(created()).toEqual([
      [
        expect.objectContaining({
          type: 'comment',
          recipient_id: 9,
          content: '回复了您的评论：父评论'
        }),
        expect.objectContaining({
          type: 'mention',
          recipient_id: 5,
          content: 'kun 在「游戏名」的评论区提到了您\n@a 看 https://a.example'
        })
      ]
    ])
  })

  it('父评论的落库 HTML 版本落后时引用它的原文, 不重渲染', async () => {
    rec.on(
      'patch_comment.findUnique',
      row({
        parent: {
          user_id: 9,
          content: '**父评论**',
          content_html: '<p><strong>父评论</strong></p>',
          content_html_version: 0
        }
      })
    )

    await onCommentPublished(11)

    expect(created()).toEqual([
      [
        expect.objectContaining({
          type: 'comment',
          content: '回复了您的评论：**父评论**'
        })
      ]
    ])
  })

  // 同一条评论会多次变为公开: 编辑后重审通过、隐藏后恢复。回复通知的正文引用父评论,
  // 父评论被编辑后正文不同, 按全字段比对就会再发一条
  it('三类通知都按 (type, sender, recipient, link) 去重, 不比对正文', async () => {
    rec.on(
      'patch_comment.findUnique',
      row({
        content: '[@a](/user/5/comment) [@b](/user/6/comment)',
        parent: { user_id: 9, content: '编辑后的父评论' }
      })
    )
    rec.on('user_message.findMany', [
      { type: 'comment', recipient_id: 9 },
      { type: 'mention', recipient_id: 5 }
    ])

    await onCommentPublished(11)

    expect(
      rec.outside.find((item) => item.label === 'user_message.findMany')?.args
    ).toEqual({
      where: {
        type: { in: ['comment', 'mention'] },
        sender_id: 7,
        recipient_id: { in: [9, 5, 6] },
        link: '/patch-10?tab=comments&commentId=11'
      },
      select: { type: true, recipient_id: true }
    })
    expect(created()).toEqual([
      [expect.objectContaining({ type: 'mention', recipient_id: 6 })]
    ])
    expect(invalidateUnreadMock.mock.calls).toEqual([[6]])
  })

  it('已全部通知过时不再写入', async () => {
    rec.on(
      'patch_comment.findUnique',
      row({ resource_id: 5, resource: { user_id: 3 } })
    )
    rec.on('user_message.findMany', [{ type: 'comment', recipient_id: 3 }])

    await onCommentPublished(11)

    expect(created()).toEqual([])
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  // 提及的 uid 取自正文, 可以是任意数字; 不过滤的话 createMany 撞外键, 整批通知都发不出去
  it('提及了不存在的用户时跳过它, 其余通知照发', async () => {
    rec.on(
      'patch_comment.findUnique',
      row({
        content: '[@ghost](/user/404/comment) [@a](/user/5/comment)',
        parent: { user_id: 9, content: 'parent' }
      })
    )
    rec.on('user.findMany', [{ id: 5 }])

    await onCommentPublished(11)

    expect(
      rec.outside.find((item) => item.label === 'user.findMany')?.args
    ).toEqual({ where: { id: { in: [404, 5] } }, select: { id: true } })
    expect(created()).toEqual([
      [
        expect.objectContaining({ type: 'comment', recipient_id: 9 }),
        expect.objectContaining({ type: 'mention', recipient_id: 5 })
      ]
    ])
  })

  // 越界的 uid 进了查询, 库会以 22003 拒绝 (P2020), 整个通知步骤随之落空:
  // 回复者在正文里写一个就能让父评论作者收不到回复通知
  it('提及了越界的 uid 时不带进任何查询, 其余通知照发', async () => {
    rec.on(
      'patch_comment.findUnique',
      row({
        content: '[@x](/user/2147483648/comment) [@a](/user/5/comment)',
        parent: { user_id: 9, content: 'parent' }
      })
    )

    await onCommentPublished(11)

    expect(
      rec.outside.find((item) => item.label === 'user.findMany')?.args
    ).toMatchObject({ where: { id: { in: [5] } } })
    expect(
      rec.outside.find((item) => item.label === 'user_message.findMany')?.args
    ).toMatchObject({ where: { recipient_id: { in: [9, 5] } } })
    expect(created()).toEqual([
      [
        expect.objectContaining({ type: 'comment', recipient_id: 9 }),
        expect.objectContaining({ type: 'mention', recipient_id: 5 })
      ]
    ])
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 提及跨评论无界: 每一轮 (即时发布、审核通过后的补发、编辑后重审) 按真正新增的收件人计费
  it('只按去重、剔除不存在的用户之后新增的提及收件人向评论者计费', async () => {
    rec.on(
      'patch_comment.findUnique',
      row({
        content:
          '[@a](/user/5/comment) [@b](/user/6/comment) [@ghost](/user/404/comment)',
        parent: { user_id: 9, content: 'parent' }
      })
    )
    rec.on('user.findMany', [{ id: 5 }, { id: 6 }])
    rec.on('user_message.findMany', [{ type: 'mention', recipient_id: 5 }])

    await onCommentPublished(11)

    expect(reserveAbuseBudgetMock).toHaveBeenCalledExactlyOnceWith(
      [{ policy: 'notify.mention', cost: 1 }],
      { uid: 7, role: 1 }
    )
    expect(created()).toEqual([
      [
        expect.objectContaining({ type: 'comment', recipient_id: 9 }),
        expect.objectContaining({ type: 'mention', recipient_id: 6 })
      ]
    ])
  })

  it('没有新增的提及时不计费', async () => {
    rec.on(
      'patch_comment.findUnique',
      row({ parent: { user_id: 9, content: 'parent' } })
    )

    await onCommentPublished(11)

    expect(reserveAbuseBudgetMock).not.toHaveBeenCalled()
    expect(created()).toHaveLength(1)
  })

  it('提及超出预算时这一轮的提及整批不发、记 warn, 回复通知照发', async () => {
    reserveAbuseBudgetMock.mockResolvedValue({
      policy: 'notify.mention',
      per: 'uid',
      retryAfterSec: 3600
    })
    rec.on(
      'patch_comment.findUnique',
      row({
        content: '[@a](/user/5/comment) [@b](/user/6/comment)',
        parent: { user_id: 9, content: 'parent' }
      })
    )

    await onCommentPublished(11)

    expect(created()).toEqual([
      [expect.objectContaining({ type: 'comment', recipient_id: 9 })]
    ])
    expect(invalidateUnreadMock.mock.calls).toEqual([[9]])
    expect(kunLog).toHaveBeenCalledExactlyOnceWith('abuse.mention_dropped', {
      commentId: 11,
      senderUid: 7,
      recipients: 2,
      retryAfterSec: 3600
    })
  })

  it('提及超出预算且没有别的通知时什么都不写', async () => {
    reserveAbuseBudgetMock.mockResolvedValue({
      policy: 'notify.mention',
      per: 'uid',
      retryAfterSec: 3600
    })
    rec.on(
      'patch_comment.findUnique',
      row({ content: '[@a](/user/5/comment)' })
    )

    await onCommentPublished(11)

    expect(created()).toEqual([])
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })

  it('写入失败只记日志, 不向调用方抛错', async () => {
    const failure = new Error('fk violation')
    rec.on(
      'patch_comment.findUnique',
      row({ parent: { user_id: 9, content: 'parent' } })
    )
    rec.on('user_message.createMany', () => {
      throw failure
    })

    await expect(onCommentPublished(11)).resolves.toBeUndefined()

    expect(kunLog).toHaveBeenCalledWith(
      'comment.notify_failed',
      { commentId: 11 },
      failure
    )
    expect(invalidateUnreadMock).not.toHaveBeenCalled()
  })
})
