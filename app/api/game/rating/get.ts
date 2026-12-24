import * as z from 'zod'
import { and, or } from '@prisma/orm-postgres/orm-client'
import { kunId, kunLimit, kunPage } from '~/validations/primitives'
import { prisma } from '~/prisma/index'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import type { KunGameRating } from '~/types/api/galgame'
import { visibleWhere } from '~/server/content/visibility'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { ratingViewerInclude, toGameRating } from './_dto'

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
  const visible = prisma.orm.public.game_rating
    .where({ game_id: gameId })
    .where(visibleWhere('rating', viewer))
  // 只看有短评的时候, 深链指过来的那一条照样算在内
  const matched = visible.where((rating) =>
    onlyWithShortSummary
      ? or(
          rating.short_summary.neq(''),
          ...(targetRatingId ? [rating.id.eq(targetRatingId)] : [])
        )
      : and()
  )

  const [data, total] = await Promise.all([
    matched
      .with(ratingViewerInclude(viewer.uid))
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(matched)
  ])

  // 深链目标不在第 1 页时单独按同一可见性口径补取并置顶;
  // 客户端追加分页已按 id 去重, 翻到目标的自然页时不会重复, total 亦已包含目标
  let rows = data
  if (
    input.page === 1 &&
    targetRatingId &&
    !data.some((rating) => rating.id === targetRatingId)
  ) {
    const target = await visible
      .where({ id: targetRatingId })
      .with(ratingViewerInclude(viewer.uid))
      .first()
    if (target) {
      rows = [target, ...data]
    }
  }

  const ratings: KunGameRating[] = rows.map(toGameRating)

  return { ratings, total }
}
