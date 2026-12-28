import * as z from 'zod'
import { or } from '@prisma/orm-postgres/orm-client'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { containsPattern } from '~/server/db/likePattern'
import { termAliasFilter } from '~/server/term/match'
import { viewerContextFromRequest } from '~/server/viewer/fromRequest'
import { searchTagSchema } from '~/validations/search'

const searchTag = async (
  input: z.infer<typeof searchTagSchema>,
  blockedTagIds: readonly number[]
) => {
  const { query } = input

  const [tags, companies] = await Promise.all([
    prisma.orm.public.game_tag
      // 登录用户自己屏蔽的标签不进联想, 与标签页的列表、搜索一致 (decision-making/5.tag-blocking.md
      // 决策 5): 选了它只会得到空结果。游客与没有屏蔽的用户条件恒真; 会社不受屏蔽影响
      .where((tag) => tag.id.notIn([...blockedTagIds]))
      .where((tag) =>
        or(
          ...query.flatMap((q) => [
            tag.name.ilike(containsPattern(q)),
            termAliasFilter(tag.alias, q)
          ])
        )
      )
      .select('id', 'name', 'count')
      .orderBy((tag) => tag.count.desc())
      .limit(50)
      .all(),
    prisma.orm.public.game_company
      .where((company) =>
        or(
          ...query.flatMap((q) => [
            company.name.ilike(containsPattern(q)),
            termAliasFilter(company.alias, q),
            termAliasFilter(company.parent_brand, q)
          ])
        )
      )
      .select('id', 'name', 'count')
      .orderBy((company) => company.count.desc())
      .limit(50)
      .all()
  ])

  const suggestions = [
    ...tags.map((tag) => ({
      id: tag.id,
      type: 'tag' as const,
      mode: 'include' as const,
      name: tag.name,
      count: tag.count
    })),
    ...companies.map((company) => ({
      id: company.id,
      type: 'company' as const,
      mode: 'include' as const,
      name: company.name,
      count: company.count
    }))
  ]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 100)
    .map(({ id, type, mode, name }) => ({ id, type, mode, name }))

  return suggestions
}

export const POST = kunRoute.post({
  auth: 'optional',
  input: searchTagSchema,
  handler: async ({ req, input }) => {
    const { blockedTagIds } = await viewerContextFromRequest(req).visibility()
    return searchTag(input, blockedTagIds)
  }
})
