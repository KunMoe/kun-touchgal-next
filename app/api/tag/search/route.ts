import * as z from 'zod'
import { or } from '@prisma/orm-postgres/orm-client'
import { prisma } from '~/prisma'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { viewerContextFromRequest } from '~/server/viewer/fromRequest'
import { containsPattern } from '~/server/db/likePattern'
import { toTermItem } from '~/server/term/item'
import { termAliasFilter } from '~/server/term/match'
import { searchTagSchema } from '~/validations/search'

const searchTag = async (
  input: z.infer<typeof searchTagSchema>,
  blockedTagIds: readonly number[]
) => {
  const { query } = input

  const tags = await prisma.orm.public.game_tag
    .where((tag) => tag.id.notIn([...blockedTagIds]))
    .where((tag) =>
      or(
        ...query.map((q) =>
          or(tag.name.ilike(containsPattern(q)), termAliasFilter(tag.alias, q))
        )
      )
    )
    .select('id', 'name', 'count', 'alias')
    .orderBy((tag) => tag.count.desc())
    .limit(100)
    .all()

  return tags.map(toTermItem)
}

export const POST = kunRoute.post({
  auth: 'user',
  input: searchTagSchema,
  handler: async ({ req, input }) => {
    const { blockedTagIds } = await viewerContextFromRequest(req).visibility()
    return searchTag(input, blockedTagIds)
  }
})
