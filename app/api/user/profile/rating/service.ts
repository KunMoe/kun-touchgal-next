import * as z from 'zod'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { getUserInfoSchema } from '~/validations/user'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import type { UserRating } from '~/types/api/user'
import { GameRefSelectField } from '~/constants/api/select'
import { visibleWhere } from '~/server/content/visibility'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate } from '~/utils/isoDate'

export const getUserGameRating = async (
  input: z.infer<typeof getUserInfoSchema>,
  viewer: KunViewer
) => {
  const { uid } = input
  const matched = prisma.orm.public.game_rating
    .where({ user_id: uid })
    .where(visibleWhere('rating', viewer))

  const [data, total] = await Promise.all([
    matched
      .include('game', (game) => kunRequired(game.with(GameRefSelectField)))
      .include('like', (like) => like.count())
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(matched)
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
    like: rating.like,
    created: toKunIsoDate(rating.created)
  }))

  return { ratings, total }
}
