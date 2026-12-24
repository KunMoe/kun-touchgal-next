import * as z from 'zod'
import { and, or } from '@prisma/orm-postgres/orm-client'
import { prisma } from '~/prisma'
import { searchCompanySchema } from '~/validations/company'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { containsPattern } from '~/server/db/likePattern'
import { toTermItem } from '~/server/term/item'
import { termAliasFilter } from '~/server/term/match'

const searchCompany = async (input: z.infer<typeof searchCompanySchema>) => {
  const { query } = input

  const matched = await prisma.orm.public.game_company
    .where((company) =>
      and(
        ...query.map((q) =>
          or(
            company.name.ilike(containsPattern(q)),
            termAliasFilter(company.alias, q),
            termAliasFilter(company.parent_brand, q)
          )
        )
      )
    )
    .select('id', 'name', 'count', 'alias')
    .orderBy((company) => company.id.asc())
    .limit(100)
    .all()
  const companies = matched.map(toTermItem)

  const fullQuery = query.join(' ').toLowerCase()
  return companies.sort((a, b) => {
    const nameA = a.name.toLowerCase()
    const nameB = b.name.toLowerCase()
    const scoreA = nameA === fullQuery ? 0 : nameA.startsWith(fullQuery) ? 1 : 2
    const scoreB = nameB === fullQuery ? 0 : nameB.startsWith(fullQuery) ? 1 : 2
    if (scoreA !== scoreB) return scoreA - scoreB
    return b.count - a.count
  })
}

export const POST = kunRoute.post({
  auth: 'public',
  input: searchCompanySchema,
  handler: ({ input }) => searchCompany(input)
})
