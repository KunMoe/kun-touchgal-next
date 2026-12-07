import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KunTx } from '~/prisma/index'
import { moderationContentExists } from '~/server/moderation/contentRef'

const tables = {
  patch_comment: { findUnique: vi.fn() },
  patch_rating: { findUnique: vi.fn() },
  patch_resource: { findUnique: vi.fn() }
}
const db = tables as unknown as KunTx

const lookups = () =>
  Object.entries(tables).flatMap(([table, { findUnique }]) =>
    findUnique.mock.calls.map(([args]) => ({ table, args }))
  )

beforeEach(() => {
  vi.resetAllMocks()
  for (const { findUnique } of Object.values(tables)) {
    findUnique.mockImplementation(
      async ({ where }: { where: { id: number } }) => ({ id: where.id })
    )
  }
})

describe('moderationContentExists', () => {
  // 每类内容只按主键查自己的表, 一条查询
  it.each([
    ['comment', 'patch_comment'],
    ['rating', 'patch_rating'],
    ['resource', 'patch_resource']
  ] as const)('%s: 按主键查 %s', async (contentType, table) => {
    await expect(
      moderationContentExists(db, { content_type: contentType, content_id: 42 })
    ).resolves.toBe(true)
    expect(lookups()).toEqual([
      { table, args: { where: { id: 42 }, select: { id: true } } }
    ])

    tables[table].findUnique.mockResolvedValueOnce(null)
    await expect(
      moderationContentExists(db, { content_type: contentType, content_id: 42 })
    ).resolves.toBe(false)
  })

  // 现有的送审入口对这三类一律带内容行的 id: null 指不到任何行
  it.each(['comment', 'rating', 'resource'])(
    '%s 的 content_id 为 null: 解析不到, 不查库',
    async (contentType) => {
      await expect(
        moderationContentExists(db, {
          content_type: contentType,
          content_id: null
        })
      ).resolves.toBe(false)
      expect(lookups()).toEqual([])
    }
  )

  // 内容挂在 user 行上, 任务的 user_id 外键是 Cascade: 任务还在, 内容就在
  it.each(['avatar', 'bio'])('%s: 恒为 true, 不查库', async (contentType) => {
    await expect(
      moderationContentExists(db, {
        content_type: contentType,
        content_id: null
      })
    ).resolves.toBe(true)
    expect(lookups()).toEqual([])
  })

  // 不认识的类型不在这里判: worker 解码不出会转人工, 不能被当成孤儿静默删掉
  it('不认识的类型: 不判为解析不到, 不查库', async () => {
    await expect(
      moderationContentExists(db, { content_type: 'galgame', content_id: 42 })
    ).resolves.toBe(true)
    expect(lookups()).toEqual([])
  })
})
