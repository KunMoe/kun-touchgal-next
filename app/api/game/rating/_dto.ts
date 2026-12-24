import { kunModels, kunRequired } from '~/prisma/builder'
import { toKunIsoDate } from '~/utils/isoDate'
import type { KunGameRating } from '~/types/api/galgame'
import type { KunRowOf } from '~/prisma/builder'

// 评价 DTO 的唯一映射: 作品页的评价列表、发布与编辑的响应都经它。点赞数与这位访客自己的点赞关系
// 一次取齐
export const ratingViewerInclude = (uid: number) =>
  kunModels.game_rating.fragment((ratings) =>
    ratings
      .include('game', (game) => kunRequired(game.select('unique_id')))
      .include('user', (user) =>
        kunRequired(user.select('id', 'name', 'avatar'))
      )
      .include('like', (like) =>
        like.combine({
          total: like.count(),
          mine: like.where({ user_id: uid }).select('user_id')
        })
      )
  )

type RatingViewerRow = KunRowOf<ReturnType<typeof ratingViewerInclude>>

export const toGameRating = (row: RatingViewerRow): KunGameRating => ({
  id: row.id,
  uniqueId: row.game.unique_id,
  recommend: row.recommend,
  overall: row.overall,
  playStatus: row.play_status,
  shortSummary: row.short_summary,
  spoilerLevel: row.spoiler_level,
  status: row.status,
  isLike: row.like.mine.length > 0,
  likeCount: row.like.total,
  userId: row.user_id,
  gameId: row.game_id,
  created: toKunIsoDate(row.created),
  updated: toKunIsoDate(row.updated),
  user: {
    id: row.user.id,
    name: row.user.name,
    avatar: row.user.avatar
  }
})
