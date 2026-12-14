import * as z from 'zod'
import { kunId, kunLimit, kunPage } from '~/validations/primitives'
import { prisma } from '~/prisma/index'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { KunPatchRating } from '~/types/api/galgame'
import { visibleWhere } from '~/server/content/visibility'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'

export const getPatchRatingSchema = z.object({
  patchId: kunId('游戏 ID'),
  page: kunPage(),
  limit: kunLimit(50),
  targetRatingId: kunId('评价 ID').optional(),
  onlyWithShortSummary: z
    .enum(['false', 'true'])
    .optional()
    .transform((value) => value === 'true')
})

export const getPatchRating = async (
  input: z.infer<typeof getPatchRatingSchema>,
  viewer: KunViewer
) => {
  const { patchId, targetRatingId, onlyWithShortSummary } = input
  const uid = viewer.uid
  const visibilityWhere = visibleWhere('rating', viewer)
  const where: Prisma.patch_ratingWhereInput = {
    patch_id: patchId,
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
    patch: { select: { unique_id: true } },
    user: {
      select: {
        id: true,
        name: true,
        avatar: true
      }
    },
    // patch_id 过滤对返回行恒真, 勿删: 无外层条件时 Prisma 把 _count
    // 编译成点赞表整表 GROUP BY, 有它才下推成按本 patch 聚合
    _count: {
      select: { like: { where: { patch_rating: { patch_id: patchId } } } }
    },
    like: {
      where: {
        user_id: uid
      }
    }
  } satisfies Prisma.patch_ratingInclude

  const [data, total] = await Promise.all([
    prisma.patch_rating.findMany({
      where,
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]),
      include
    }),
    prisma.patch_rating.count({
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
    const target = await prisma.patch_rating.findFirst({
      where: {
        id: targetRatingId,
        patch_id: patchId,
        AND: [visibilityWhere]
      },
      include
    })
    if (target) {
      rows = [target, ...data]
    }
  }

  const ratings: KunPatchRating[] = rows.map((rating) => ({
    id: rating.id,
    uniqueId: rating.patch.unique_id,
    recommend: rating.recommend,
    overall: rating.overall,
    playStatus: rating.play_status,
    shortSummary: rating.short_summary,
    spoilerLevel: rating.spoiler_level,
    status: rating.status,
    isLike: rating.like.length > 0,
    likeCount: rating._count.like,
    userId: rating.user_id,
    patchId: rating.patch_id,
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
