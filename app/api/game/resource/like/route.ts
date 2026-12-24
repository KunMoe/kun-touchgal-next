import { NextResponse } from 'next/server'
import { kunRequired } from '~/prisma/builder'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { defineLikeTarget, setLike } from '~/app/api/game/_like'
import { gameResourceLikeSchema } from '~/validations/game'
import { recordKunChanges } from '~/server/cache/publish'
import { decideContentAction } from '~/utils/content/policy'
import {
  buildResourceLink,
  resourceLikeLinkVariants
} from '~/utils/game/gameLink'

const resourceLikeTarget = defineLikeTarget({
  name: 'resource.like',
  load: async (id, viewer) =>
    decideContentAction(
      'resource',
      await prisma.orm.public.game_resource
        .where({ id })
        .include('game', (game) =>
          kunRequired(game.select('name', 'unique_id'))
        )
        .first(),
      viewer,
      'like'
    ),
  notFound: '未找到资源',
  insertLike: (tx, uid, resource) =>
    tx.orm.public.user_game_resource_like_relation.createAndCount(
      [{ user_id: uid, resource_id: resource.id }],
      { onConflict: 'skip' }
    ),
  deleteLike: (tx, uid, resource) =>
    tx.orm.public.user_game_resource_like_relation
      .where({ user_id: uid, resource_id: resource.id })
      .deleteAndCount(),
  notice: (resource) => ({
    content: `赞了您在「${resource.game.name}」下发布的资源`,
    link: buildResourceLink(resource.game.unique_id, resource.id)
  }),
  // 改分区之前点的赞, 通知里带着当时的分区 (T55 之前的链接都带): 新旧形态一起认
  noticeMatch: (resource) => (message) =>
    message.link.in(
      resourceLikeLinkVariants(resource.game.unique_id, resource.id)
    ),
  invalidate: (ctx, resource) =>
    recordKunChanges(ctx, [
      {
        kind: 'resourceReaction',
        gameId: resource.game_id,
        reaction: 'like'
      }
    ])
})

export const PUT = kunRoute.put({
  auth: 'user',
  input: gameResourceLikeSchema,
  handler: async ({ input, actor }) => {
    // 成功时是点赞后的布尔状态, kunRoute 的返回类型不收布尔, 在这里序列化
    const response = await setLike(
      resourceLikeTarget,
      input.resourceId,
      actor,
      input.isLike
    )
    return NextResponse.json(response)
  }
})
