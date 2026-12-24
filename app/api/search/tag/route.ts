import * as z from 'zod'
import { or } from '@prisma/orm-postgres/orm-client'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { containsPattern } from '~/server/db/likePattern'
import { termAliasFilter } from '~/server/term/match'
import { searchTagSchema } from '~/validations/search'

const searchTag = async (input: z.infer<typeof searchTagSchema>) => {
  const { query } = input

  const [tags, companies] = await Promise.all([
    prisma.orm.public.game_tag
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
  auth: 'public',
  input: searchTagSchema,
  handler: ({ input }) => searchTag(input)
})
