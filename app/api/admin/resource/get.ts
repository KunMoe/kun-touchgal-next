import * as z from 'zod'
import { and, or } from '@prisma/orm-postgres/orm-client'
import { prisma } from '~/prisma/index'
import { adminResourcePaginationSchema } from '~/validations/admin'
import { containsPattern } from '~/server/db/likePattern'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import {
  adminResourceInclude,
  toAdminResource
} from '~/app/api/game/resource/_dto'

export const getGameResource = async (
  input: z.infer<typeof adminResourcePaginationSchema>
) => {
  const { search, searchType, userId, resourceId } = input

  const matched = prisma.orm.public.game_resource.where((resource) => {
    const conditions = []
    if (search) {
      const pattern = containsPattern(search)
      conditions.push(
        searchType === 'info'
          ? or(resource.name.ilike(pattern), resource.note.ilike(pattern))
          : resource.links.some((link) =>
              or(link.content.ilike(pattern), link.hash.ilike(pattern))
            )
      )
    }
    if (resourceId) {
      conditions.push(resource.id.eq(resourceId))
    }
    if (userId) {
      conditions.push(resource.user_id.eq(userId))
    }
    return and(...conditions)
  })

  const [data, total] = await Promise.all([
    matched
      .with(adminResourceInclude)
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(matched)
  ])

  const resources = data.map(toAdminResource)

  return { resources, total }
}
