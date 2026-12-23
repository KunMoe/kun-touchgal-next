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
    prisma.user.count(),
    prisma.game.count(),
    prisma.game_resource.count({
      where: { section: 'galgame' }
    }),
    prisma.game_resource.count({
      where: { section: 'patch' }
    }),
    prisma.game_comment.count()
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
