import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_comment: { all: findManyMock, count: countMock }
  })
)

import { KUN_MARKDOWN_PROFILES } from '~/server/render/profiles'
import { adminCommentExcerpt, getComment } from '~/app/api/admin/comment/get'

const COMMENT_HTML_VERSION = KUN_MARKDOWN_PROFILES.comment.version
const input = { page: 1, limit: 30 } as Parameters<typeof getComment>[0]

const commentRow = (html: string, version: number) => ({
  id: 1,
  content: '## New Arrivals\n\n**粗体** <https://a.example>',
  content_html: html,
  content_html_version: version,
  status: 0,
  game_id: 10,
  created: new Date('2026-01-01T00:00:00.000Z'),
  game: { unique_id: 'abcd1234', name: '游戏' },
  user: { id: 2, name: 'kun', avatar: '' },
  resource: null as { id: number; status: number } | null,
  like_by: 0
})

beforeEach(() => {
  vi.resetAllMocks()
  countMock.mockResolvedValue(1)
})

describe('后台评论列表的摘要', () => {
  it('取落库 HTML 的显示文本: 标题不转大写, 自动链接不被吞掉', async () => {
    findManyMock.mockResolvedValue([
      commentRow(
        '<h2>New Arrivals</h2>\n<p><strong>粗体</strong> <a href="https://a.example">https://a.example</a></p>',
        COMMENT_HTML_VERSION
      )
    ])

    const { comments } = await getComment(input)

    expect(comments[0].content).toBe('New Arrivals 粗体 https://a.example')
  })

  it('摘要按码点截到 233, 编辑响应用的是同一个函数', () => {
    const text = `${'字'.repeat(232)}😀尾`

    expect(
      adminCommentExcerpt({
        content: text,
        content_html: `<p>${text}</p>`,
        content_html_version: COMMENT_HTML_VERSION
      })
    ).toBe(`${'字'.repeat(232)}😀`)
  })

  it('版本落后的评论显示原文, 不是空白', async () => {
    findManyMock.mockResolvedValue([commentRow('', 0)])

    const { comments } = await getComment(input)

    expect(comments[0].content).toBe(
      '## New Arrivals **粗体** <https://a.example>'
    )
  })
})

describe('后台评论列表的所属资源', () => {
  it('资源评论带上资源的 id 与状态, 作品评论为 null', async () => {
    const row = commentRow('<p>a</p>', COMMENT_HTML_VERSION)
    findManyMock.mockResolvedValue([
      { ...row, resource: { id: 12, status: 1 } },
      row
    ])

    const { comments } = await getComment(input)

    expect(comments.map((comment) => comment.resource)).toEqual([
      { id: 12, status: 1 },
      null
    ])
  })
})

describe('后台评论列表的排序', () => {
  it('只按主键, 不排序整张表', async () => {
    findManyMock.mockResolvedValue([])

    await getComment({ ...input, page: 2 })

    expect(findManyMock.mock.calls[0][0]).toMatchObject({
      orderBy: [{ id: 'desc' }],
      offset: 30,
      limit: 30
    })
  })
})
