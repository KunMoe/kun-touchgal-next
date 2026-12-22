import { describe, expect, it } from 'vitest'
import { replaceComment } from '~/components/patch/comment/replaceComment'
import { toKunIsoDate } from '~/utils/isoDate'
import type { PatchComment } from '~/types/api/patch'
import type { KunSafeHtml } from '~/types/content'

const comment = (
  id: number,
  parentId: number | null,
  overrides: Partial<PatchComment> = {}
): PatchComment => ({
  id,
  uniqueId: 'p',
  content: `c${id}` as KunSafeHtml,
  isLike: false,
  isSpoiler: false,
  status: 0,
  likeCount: 0,
  parentId,
  replyToId: parentId,
  userId: 1,
  patchId: 1,
  created: toKunIsoDate(new Date('2026-01-01T00:00:00.000Z')),
  updated: toKunIsoDate(new Date('2026-01-01T00:00:00.000Z')),
  reply: [],
  user: { id: 1, name: 'a', avatar: '' },
  ...overrides
})

const root = (id: number, reply: PatchComment[] = []) => ({
  ...comment(id, null),
  reply
})

const edited = (id: number, parentId: number | null) =>
  comment(id, parentId, { content: '改后' as KunSafeHtml, status: 1 })

describe('replaceComment', () => {
  it('根评论按 id 整条替换, 保留本地已有的回复, 别的根评论引用不变', () => {
    const replies = [comment(11, 1)]
    const prev = [root(1, replies), root(2)]

    const next = replaceComment(prev, edited(1, null))

    expect(next[0]).toEqual({ ...edited(1, null), reply: replies })
    expect(next[1]).toBe(prev[1])
  })

  it('回复按 id 在原位替换, 别的根评论与回复引用不变', () => {
    const prev = [root(1, [comment(11, 1), comment(12, 1)]), root(2)]

    const next = replaceComment(prev, edited(11, 1))

    expect(next[0].reply).toEqual([edited(11, 1), prev[0].reply[1]])
    expect(next[0].reply[1]).toBe(prev[0].reply[1])
    expect(next[1]).toBe(prev[1])
  })

  // 保存在途时关掉弹窗翻了页: 编辑的响应不许把这条评论带进现在这一页
  it('根评论不在这一页: 原样返回, 不插入', () => {
    const prev = [root(1), root(2)]

    expect(replaceComment(prev, edited(3, null))).toBe(prev)
  })

  it('回复所在的根评论不在这一页: 原样返回', () => {
    const prev = [root(1, [comment(11, 1)])]

    expect(replaceComment(prev, edited(21, 2))).toBe(prev)
  })

  it('根评论还在而回复已经不在: 原样返回, 不追加', () => {
    const prev = [root(1, [comment(11, 1)])]

    expect(replaceComment(prev, edited(12, 1))).toBe(prev)
  })
})
