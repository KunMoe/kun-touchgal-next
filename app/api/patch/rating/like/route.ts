import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { defineLikeTarget, toggleLike } from '~/app/api/patch/_like'
import { PatchRefSelectField } from '~/constants/api/select'
import { decideContentAction } from '~/utils/content/policy'

const ratingIdSchema = z.object({
  ratingId: kunId('评价 ID')
})

const ratingLikeTarget = defineLikeTarget({
  name: 'rating.like',
  load: async (id, viewer) =>
    decideContentAction(
      'rating',
      await prisma.patch_rating.findUnique({
        where: { id },
        include: { patch: { select: PatchRefSelectField } }
      }),
      viewer,
      'like'
    ),
  notFound: '评价不存在',
  insertLike: (tx, uid, rating) =>
    tx.patch_rating_like.createMany({
      data: { patch_rating_id: rating.id, user_id: uid },
      skipDuplicates: true
    }),
  deleteLike: (tx, uid, rating) =>
    tx.patch_rating_like.deleteMany({
      where: { patch_rating_id: rating.id, user_id: uid }
    }),
  notice: (rating) => ({
    content: `赞了您的评价：${rating.short_summary.slice(0, 107)}`,
    link: `/${rating.patch.unique_id}?tab=rating&ratingId=${rating.id}`
  }),
  // 评价没有内嵌点赞数的共享缓存
  invalidate: () => undefined
})

export const PUT = kunRoute.put({
  auth: 'user',
  legacyDeny: { unauthenticated: '请先登录' },
  input: ratingIdSchema,
  handler: async ({ input, actor }) => {
    // 成功时是点赞后的布尔状态, kunRoute 的返回类型不收布尔, 在这里序列化
    const response = await toggleLike(ratingLikeTarget, input.ratingId, actor)
    return NextResponse.json(response)
  }
})
