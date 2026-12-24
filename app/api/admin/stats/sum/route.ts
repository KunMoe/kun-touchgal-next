import { kunCount } from '~/server/db/rows'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import type { SumData } from '~/types/api/admin'

const getSumData = async (): Promise<SumData> => {
  const [
    userCount,
    galgameCount,
    galgameResourceCount,
    galgamePatchResourceCount,
    galgameCommentCount
  ] = await Promise.all([
    kunCount(prisma.orm.public.user),
    kunCount(prisma.orm.public.game),
    kunCount(prisma.orm.public.game_resource.where({ section: 'galgame' })),
    kunCount(prisma.orm.public.game_resource.where({ section: 'patch' })),
    kunCount(prisma.orm.public.game_comment)
  ])

  return {
    userCount,
    galgameCount,
    galgameResourceCount,
    galgamePatchResourceCount,
    galgameCommentCount
  }
}

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  handler: () => getSumData()
})
