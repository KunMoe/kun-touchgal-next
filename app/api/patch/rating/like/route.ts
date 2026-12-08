import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { defineLikeTarget, setLike } from '~/app/api/patch/_like'
import { patchRatingLikeSchema } from '~/validations/patch'
import { PatchRefSelectField } from '~/constants/api/select'
import { decideContentAction } from '~/utils/content/policy'
import { buildRatingLink } from '~/utils/patch/patchLink'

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
    link: buildRatingLink(rating.patch.unique_id, rating.id)
  }),
  // 评价没有内嵌点赞数的共享缓存
  invalidate: () => undefined
})

export const PUT = kunRoute.put({
  auth: 'user',
  legacyDeny: { unauthenticated: '请先登录' },
  input: patchRatingLikeSchema,
  handler: async ({ input, actor }) => {
    // 成功时是点赞后的布尔状态, kunRoute 的返回类型不收布尔, 在这里序列化
    const response = await setLike(
      ratingLikeTarget,
      input.ratingId,
      actor,
      input.isLike
    )
    return NextResponse.json(response)
  }
})
