import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getUserInfoSchema } from '~/validations/user'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import type { UserRating } from '~/types/api/user'
import { GameRefSelectField } from '~/constants/api/select'
import { visibleWhere } from '~/server/content/visibility'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'

export const getUserGameRating = async (
  input: z.infer<typeof getUserInfoSchema>,
  viewer: KunViewer
) => {
  const { uid } = input
  const visibilityWhere = visibleWhere('rating', viewer)

  const [data, total] = await Promise.all([
    prisma.game_rating.findMany({
      where: { user_id: uid, ...visibilityWhere },
      include: {
        game: { select: GameRefSelectField },
        // user_id 过滤对返回行恒真, 勿删: 无外层条件时 Prisma 把 _count
        // 编译成点赞表整表 GROUP BY, 有它才下推成按该用户聚合
        _count: {
          select: { like: { where: { game_rating: { user_id: uid } } } }
        }
      },
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }])
    }),
    prisma.game_rating.count({
      where: { user_id: uid, ...visibilityWhere }
    })
  ])

  const ratings: UserRating[] = data.map((rating) => ({
    id: rating.id,
    gameUniqueId: rating.game.unique_id,
    gameName: rating.game.name,
    recommend: rating.recommend,
    overall: rating.overall,
    playStatus: rating.play_status,
    shortSummary: rating.short_summary,
    spoilerLevel: rating.spoiler_level,
    like: rating._count.like,
    created: toKunIsoDate(rating.created)
  }))

  return { ratings, total }
}
