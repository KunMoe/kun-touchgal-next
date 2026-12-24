import * as z from 'zod'
import { kunInt } from '~/validations/primitives'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { kunCount } from '~/server/db/rows'
import type { OverviewData } from '~/types/api/admin'

const daysSchema = z.object({
  days: kunInt(1, 60, '统计天数须为 1～60 的整数')
})

const getOverviewData = async (days: number): Promise<OverviewData> => {
  const time = new Date()
  time.setDate(time.getDate() - days)

  const [newUser, newActiveUser, newGalgame, newGalgameResource, newComment] =
    await Promise.all([
      kunCount(prisma.orm.public.user.where((user) => user.created.gte(time))),
      kunCount(
        prisma.orm.public.user.where((user) =>
          user.last_login_time.gte(time.getTime().toString())
        )
      ),
      kunCount(prisma.orm.public.game.where((game) => game.created.gte(time))),
      kunCount(
        prisma.orm.public.game_resource.where((resource) =>
          resource.created.gte(time)
        )
      ),
      kunCount(
        prisma.orm.public.game_comment.where((comment) =>
          comment.created.gte(time)
        )
      )
    ])

  return { newUser, newActiveUser, newGalgame, newGalgameResource, newComment }
}

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  input: daysSchema,
  handler: ({ input }) => getOverviewData(input.days)
})
