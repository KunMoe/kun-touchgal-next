import * as z from 'zod'
import { kunId, kunLimit, kunPage } from '~/validations/primitives'
import { prisma } from '~/prisma/index'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { KunGameRating } from '~/types/api/galgame'
import { visibleWhere } from '~/server/content/visibility'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'

export const getGameRatingSchema = z.object({
  gameId: kunId('游戏 ID'),
  page: kunPage(),
  limit: kunLimit(50),
  targetRatingId: kunId('评价 ID').optional(),
  onlyWithShortSummary: z
    .enum(['false', 'true'])
    .optional()
    .transform((value) => value === 'true')
})

export const getGameRating = async (
  input: z.infer<typeof getGameRatingSchema>,
  viewer: KunViewer
) => {
  const { gameId, targetRatingId, onlyWithShortSummary } = input
  const uid = viewer.uid
  const visibilityWhere = visibleWhere('rating', viewer)
  const where: Prisma.game_ratingWhereInput = {
    game_id: gameId,
    AND: [
      visibilityWhere,
      ...(onlyWithShortSummary
        ? [
            {
              OR: [
                { short_summary: { not: '' } },
                ...(targetRatingId ? [{ id: targetRatingId }] : [])
              ]
            }
          ]
        : [])
    ]
  }
  const include = {
    game: { select: { unique_id: true } },
    user: {
      select: {
        id: true,
        name: true,
        avatar: true
      }
    },
    // game_id 过滤对返回行恒真, 勿删: 无外层条件时 Prisma 把 _count
    // 编译成点赞表整表 GROUP BY, 有它才下推成按本 game 聚合
    _count: {
      select: { like: { where: { game_rating: { game_id: gameId } } } }
    },
    like: {
      where: {
        user_id: uid
      }
    }
  } satisfies Prisma.game_ratingInclude

  const [data, total] = await Promise.all([
    prisma.game_rating.findMany({
      where,
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]),
      include
    }),
    prisma.game_rating.count({
      where
    })
  ])

  // 深链目标不在第 1 页时单独按同一可见性口径补取并置顶;
  // 客户端追加分页已按 id 去重, 翻到目标的自然页时不会重复, total 亦已包含目标
  let rows = data
  if (
    input.page === 1 &&
    targetRatingId &&
    !data.some((rating) => rating.id === targetRatingId)
  ) {
    const target = await prisma.game_rating.findFirst({
      where: {
        id: targetRatingId,
        game_id: gameId,
        AND: [visibilityWhere]
      },
      include
    })
    if (target) {
      rows = [target, ...data]
    }
  }

  const ratings: KunGameRating[] = rows.map((rating) => ({
    id: rating.id,
    uniqueId: rating.game.unique_id,
    recommend: rating.recommend,
    overall: rating.overall,
    playStatus: rating.play_status,
    shortSummary: rating.short_summary,
    spoilerLevel: rating.spoiler_level,
    status: rating.status,
    isLike: rating.like.length > 0,
    likeCount: rating._count.like,
    userId: rating.user_id,
    gameId: rating.game_id,
    created: toKunIsoDate(rating.created),
    updated: toKunIsoDate(rating.updated),
    user: {
      id: rating.user.id,
      name: rating.user.name,
      avatar: rating.user.avatar
    }
  }))

  return { ratings, total }
}
