import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findManyMock, countMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_report: { all: findManyMock, count: countMock }
  })
)

import { KUN_MARKDOWN_PROFILES } from '~/server/render/profiles'
import { getReport } from '~/app/api/admin/report/service'

const COMMENT_HTML_VERSION = KUN_MARKDOWN_PROFILES.comment.version
const input = { tab: 'pending', targetType: 'comment', page: 1, limit: 20 }

const reportRow = (comment: {
  content: string
  content_html: string
  content_html_version: number
}) => ({
  id: 1,
  target_type: 'comment',
  status: 0,
  reason: '广告',
  handler_reply: null,
  handled_at: null,
  created: new Date('2026-01-01T00:00:00.000Z'),
  sender: { id: 2, name: 'sender', avatar: '' },
  reported_user: { id: 3, name: 'reported', avatar: '' },
  handler: null,
  game: { id: 10, unique_id: 'abcd1234', name: '游戏' },
  comment: { id: 5, resource_id: null, ...comment },
  rating: null
})

const previewOf = async (comment: Parameters<typeof reportRow>[0]) => {
  findManyMock.mockResolvedValue([reportRow(comment)])
  const { reports } = await getReport(input as Parameters<typeof getReport>[0])
  return reports[0].comment?.contentPreview
}

beforeEach(() => {
  vi.resetAllMocks()
  countMock.mockResolvedValue(1)
})

describe('举报列表的评论预览', () => {
  it('取落库 HTML 的列与原文一起读出', async () => {
    findManyMock.mockResolvedValue([])
    await getReport(input as Parameters<typeof getReport>[0])

    expect(findManyMock.mock.calls[0][0].include.comment.select).toMatchObject({
      content: true,
      content_html: true,
      content_html_version: true
    })
  })

  // P05-03: 对原文跑 HTML 转换器会把 <…> 当标签吞掉、留下 markdown 语法
  it('从已净化 HTML 取 audit 投影: 链接地址与尖括号都在', async () => {
    expect(
      await previewOf({
        content:
          '加群 <https://t.me/joinchat/XXXX> [领资源](https://pan.example.com/s/abc) `Map<string, number>`',
        content_html:
          '<p>加群 <a href="https://t.me/joinchat/XXXX">https://t.me/joinchat/XXXX</a> <a href="https://pan.example.com/s/abc">领资源</a> <code>Map&#x3C;string, number></code></p>',
        content_html_version: COMMENT_HTML_VERSION
      })
    ).toBe(
      '加群 https://t.me/joinchat/XXXX 领资源 [https://pan.example.com/s/abc] Map<string, number>'
    )
  })

  it('版本落后的评论显示原文, 不是空白', async () => {
    expect(
      await previewOf({
        content: '**广告** <https://t.me/joinchat/XXXX>',
        content_html: '',
        content_html_version: 0
      })
    ).toBe('**广告** <https://t.me/joinchat/XXXX>')
  })

  it('按码点截到 300', async () => {
    expect(
      await previewOf({
        content: `${'字'.repeat(299)}😀尾`,
        content_html: `<p>${'字'.repeat(299)}😀尾</p>`,
        content_html_version: COMMENT_HTML_VERSION
      })
    ).toBe(`${'字'.repeat(299)}😀`)
  })
})
