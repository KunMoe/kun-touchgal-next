import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { adminRatingPaginationSchema } from '~/validations/admin'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'
import type { AdminRating } from '~/types/api/admin'

export const getRating = async (
  input: z.infer<typeof adminRatingPaginationSchema>
) => {
  const { search, searchType, userId } = input
  const normalizedSearch = search?.trim()

  const where = (() => {
    if (searchType === 'user' && userId) {
      return { user_id: userId }
    }

    if (!normalizedSearch) {
      return {}
    }

    return {
      short_summary: {
        contains: normalizedSearch,
        mode: 'insensitive' as const
      }
    }
  })()

  const [data, total] = await Promise.all([
    prisma.game_rating.findMany({
      where,
      // 只按主键排: created 没有单独的索引, 按它排每页都要排序整张 game_rating; id 自增, 与 created 同序
      ...kunPageSlice(input, [{ id: 'desc' }]),
      include: {
        game: {
          select: {
            name: true,
            unique_id: true
          }
        },
        user: {
          select: {
            id: true,
            name: true,
            avatar: true
          }
        },
        _count: {
          select: {
            like: true
          }
        }
      }
    }),
    prisma.game_rating.count({ where })
  ])

  const ratings: AdminRating[] = data.map((rating) => ({
    id: rating.id,
    uniqueId: rating.game.unique_id,
    user: rating.user,
    recommend: rating.recommend,
    overall: rating.overall,
    playStatus: rating.play_status,
    shortSummary: rating.short_summary.slice(0, 233),
    spoilerLevel: rating.spoiler_level,
    gameName: rating.game.name,
    gameId: rating.game_id,
    like: rating._count.like,
    status: rating.status,
    created: toKunIsoDate(rating.created)
  }))

  return { ratings, total }
}
