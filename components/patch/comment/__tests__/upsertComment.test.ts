import { describe, expect, it } from 'vitest'
import { upsertComment } from '~/components/patch/comment/upsertComment'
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

describe('upsertComment', () => {
  it('新的根评论插到最前', () => {
    const prev = [root(1), root(2)]

    expect(upsertComment(prev, comment(3, null)).map((c) => c.id)).toEqual([
      3, 1, 2
    ])
  })

  // 发布在途时重新拉过列表, 新列表里已经有这一条: 不插第二份
  it('根评论已经在树里: 原位替换, 保留本地已有的回复', () => {
    const replies = [comment(11, 1)]
    const prev = [root(1, replies), root(2)]
    const published = comment(1, null, { content: '新' as KunSafeHtml })

    const next = upsertComment(prev, published)

    expect(next).toEqual([{ ...published, reply: replies }, prev[1]])
    expect(next[1]).toBe(prev[1])
  })

  it('新的回复追加到所在根评论的回复末尾, 别的根评论引用不变', () => {
    const prev = [root(1, [comment(11, 1)]), root(2)]

    const next = upsertComment(prev, comment(12, 1, { replyToId: 11 }))

    expect(next[0].reply.map((r) => r.id)).toEqual([11, 12])
    expect(next[1]).toBe(prev[1])
  })

  it('回复已经在树里: 原位替换', () => {
    const prev = [root(1, [comment(11, 1), comment(12, 1)])]
    const published = comment(11, 1, { content: '新' as KunSafeHtml })

    const next = upsertComment(prev, published)

    expect(next[0].reply).toEqual([published, prev[0].reply[1]])
  })

  it('所在根评论不在这一页: 原样返回', () => {
    const prev = [root(1, [comment(11, 1)])]

    expect(upsertComment(prev, comment(21, 2))).toBe(prev)
  })

  // parentId 是所在根评论, 不是直接父评论: 回复的回复也进根评论的 reply, 不往回复里嵌
  it('回复的回复按 parentId 进根评论的 reply', () => {
    const prev = [root(1, [comment(11, 1)])]

    const next = upsertComment(prev, comment(12, 1, { replyToId: 11 }))

    expect(next[0].reply.map((r) => r.id)).toEqual([11, 12])
    expect(next[0].reply[0].reply).toEqual([])
  })
})
