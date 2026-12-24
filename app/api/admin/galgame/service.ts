import * as z from 'zod'
import { and } from '@prisma/orm-postgres/orm-client'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { adminGalgamePaginationSchema } from '~/validations/admin'
import { containsPattern } from '~/server/db/likePattern'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate } from '~/utils/isoDate'
import type { AdminGalgame } from '~/types/api/admin'

export const getGalgame = async (
  input: z.infer<typeof adminGalgamePaginationSchema>
) => {
  const { search } = input

  const matched = prisma.orm.public.game.where((game) =>
    search ? game.name.ilike(containsPattern(search)) : and()
  )

  const [data, total] = await Promise.all([
    matched
      .select('id', 'unique_id', 'name', 'banner', 'created')
      .include('user', (user) =>
        kunRequired(user.select('id', 'name', 'avatar'))
      )
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(matched)
  ])

  const galgames: AdminGalgame[] = data.map((galgame) => ({
    id: galgame.id,
    uniqueId: galgame.unique_id,
    name: galgame.name,
    banner: galgame.banner,
    user: galgame.user,
    created: toKunIsoDate(galgame.created)
  }))

  return { galgames, total }
}
