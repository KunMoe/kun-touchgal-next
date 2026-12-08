import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    patch_comment: { findMany: findManyMock, count: countMock }
  }
}))

import { KUN_MARKDOWN_PROFILES } from '~/server/render/profiles'
import { getComment } from '~/app/api/admin/comment/get'

const COMMENT_HTML_VERSION = KUN_MARKDOWN_PROFILES.comment.version
const input = { page: 1, limit: 30 } as Parameters<typeof getComment>[0]

const commentRow = (html: string, version: number) => ({
  id: 1,
  content: '## NEW\n\n**粗体** <https://a.example>',
  content_html: html,
  content_html_version: version,
  status: 0,
  patch_id: 10,
  created: new Date('2026-01-01T00:00:00.000Z'),
  patch: { unique_id: 'abcd1234', name: '游戏' },
  user: { id: 2, name: 'kun', avatar: '' },
  _count: { like_by: 0 }
})

beforeEach(() => {
  vi.resetAllMocks()
  countMock.mockResolvedValue(1)
})

describe('后台评论列表的摘要', () => {
  it('取落库 HTML 的显示文本: 标题不转大写, 自动链接不被吞掉', async () => {
    findManyMock.mockResolvedValue([
      commentRow(
        '<h2>NEW</h2>\n<p><strong>粗体</strong> <a href="https://a.example">https://a.example</a></p>',
        COMMENT_HTML_VERSION
      )
    ])

    const { comments } = await getComment(input)

    expect(comments[0].content).toBe('NEW 粗体 https://a.example')
  })

  it('版本落后的评论显示原文, 不是空白', async () => {
    findManyMock.mockResolvedValue([commentRow('', 0)])

    const { comments } = await getComment(input)

    expect(comments[0].content).toBe('## NEW **粗体** <https://a.example>')
  })
})
