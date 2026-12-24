import { NextResponse } from 'next/server'
import { kunRequired } from '~/prisma/builder'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { defineLikeTarget, setLike } from '~/app/api/game/_like'
import { gameRatingLikeSchema } from '~/validations/game'
import { GameRefSelectField } from '~/constants/api/select'
import { decideContentAction } from '~/utils/content/policy'
import { buildRatingLink } from '~/utils/game/gameLink'

const ratingLikeTarget = defineLikeTarget({
  name: 'rating.like',
  load: async (id, viewer) =>
    decideContentAction(
      'rating',
      await prisma.orm.public.game_rating
        .where({ id })
        .include('game', (game) => kunRequired(game.with(GameRefSelectField)))
        .first(),
      viewer,
      'like'
    ),
  notFound: '评价不存在',
  insertLike: (tx, uid, rating) =>
    tx.orm.public.game_rating_like.createAndCount(
      [{ game_rating_id: rating.id, user_id: uid }],
      { onConflict: 'skip' }
    ),
  deleteLike: (tx, uid, rating) =>
    tx.orm.public.game_rating_like
      .where({ game_rating_id: rating.id, user_id: uid })
      .deleteAndCount(),
  notice: (rating) => ({
    content: `赞了您的评价：${rating.short_summary.slice(0, 107)}`,
    link: buildRatingLink(rating.game.unique_id, rating.id)
  }),
  // 评价没有内嵌点赞数的共享缓存
  invalidate: () => undefined
})

export const PUT = kunRoute.put({
  auth: 'user',
  legacyDeny: { unauthenticated: '请先登录' },
  input: gameRatingLikeSchema,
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
