import { describe, expect, it } from 'vitest'
import { toPatchComment } from '~/app/api/patch/comment/_dto'
import type { KunSafeHtml } from '~/types/content'

type DtoRow = Parameters<typeof toPatchComment>[0]

const row = {
  id: 11,
  is_spoiler: false,
  status: 0,
  parent_id: null,
  user_id: 7,
  patch_id: 10,
  created: new Date('2026-01-01T00:00:00.000Z'),
  updated: new Date('2026-01-01T00:00:00.000Z'),
  user: { id: 7, name: 'kun', avatar: '' },
  patch: { unique_id: 'abcd1234' },
  _count: { like_by: 0 }
} as unknown as DtoRow

// 删除确认框与举报标签显示的预览: 与正文出自同一段 HTML 的显示文本
describe('toPatchComment 的 contentPreview', () => {
  it('取显示文本: 标题不转大写, 链接不追加地址', () => {
    const comment = toPatchComment(row, {
      html: '<h2>New Arrivals</h2>\n<p><a href="https://a.example">链接</a> 正文</p>' as KunSafeHtml,
      isLike: false,
      rootId: null,
      replyToUser: null
    })

    expect(comment.contentPreview).toBe('New Arrivals 链接 正文')
  })

  it('只有图片的评论预览是占位, 不是空白', () => {
    const comment = toPatchComment(row, {
      html: '<p><img src="https://a.example/x.webp" alt="" loading="lazy" decoding="async"></p>' as KunSafeHtml,
      isLike: false,
      rootId: null,
      replyToUser: null
    })

    expect(comment.contentPreview).toBe('[图片]')
  })
})
