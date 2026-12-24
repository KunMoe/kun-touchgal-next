import * as z from 'zod'
import { and, or } from '@prisma/orm-postgres/orm-client'
import { prisma } from '~/prisma/index'
import { adminResourceApplyPaginationSchema } from '~/validations/admin'
import { containsPattern } from '~/server/db/likePattern'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import {
  adminResourceInclude,
  toAdminResource
} from '~/app/api/game/resource/_dto'
import { RESOURCE_STATUS } from '~/constants/contentStatus'

export const getGameResourceApply = async (
  input: z.infer<typeof adminResourceApplyPaginationSchema>
) => {
  const { search } = input

  const matched = prisma.orm.public.game_resource
    .where({ status: RESOURCE_STATUS.awaitingApproval })
    .where((resource) => {
      if (!search) {
        return and()
      }

      const pattern = containsPattern(search)
      return resource.links.some((link) =>
        or(link.content.ilike(pattern), link.hash.ilike(pattern))
      )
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
