import * as z from 'zod'
import { and } from '@prisma/orm-postgres/orm-client'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { adminRatingPaginationSchema } from '~/validations/admin'
import { containsPattern } from '~/server/db/likePattern'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate } from '~/utils/isoDate'
import type { AdminRating } from '~/types/api/admin'

export const getRating = async (
  input: z.infer<typeof adminRatingPaginationSchema>
) => {
  const { search, searchType, userId } = input
  const normalizedSearch = search?.trim()

  const matched = prisma.orm.public.game_rating.where((rating) => {
    if (searchType === 'user' && userId) {
      return rating.user_id.eq(userId)
    }

    return normalizedSearch
      ? rating.short_summary.ilike(containsPattern(normalizedSearch))
      : and()
  })

  const [data, total] = await Promise.all([
    matched
      .include('game', (game) => kunRequired(game.select('name', 'unique_id')))
      .include('user', (user) =>
        kunRequired(user.select('id', 'name', 'avatar'))
      )
      .include('like', (like) => like.count())
      // 只按主键排: created 没有单独的索引, 按它排每页都要排序整张 game_rating; id 自增, 与 created 同序
      .with(kunPageSlice(input, [{ id: 'desc' }]))
      .all(),
    kunCount(matched)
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
    like: rating.like,
    status: rating.status,
    created: toKunIsoDate(rating.created)
  }))

  return { ratings, total }
}
