import * as z from 'zod'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { getUserInfoSchema } from '~/validations/user'
import { commentExcerpt } from '~/server/game/comment/html'
import { GameRefSelectField } from '~/constants/api/select'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import type { UserComment } from '~/types/api/user'
import { isContentVisible } from '~/utils/content/policy'
import { commentContainerWhere } from '~/server/content/visibility'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate } from '~/utils/isoDate'

export const getUserComment = async (
  input: z.infer<typeof getUserInfoSchema>,
  viewer: KunViewer
) => {
  const { uid } = input
  // 评论自身可见, 且所属资源 (若有) 对 viewer 可见: 资源被隐藏或仍在待审时, 它下面的评论不列出
  const matched = prisma.orm.public.game_comment
    .where({ user_id: uid })
    .where(commentContainerWhere(viewer))

  const [data, total] = await Promise.all([
    matched
      .select(
        'id',
        'content',
        'content_html',
        'content_html_version',
        'user_id',
        'game_id',
        'resource_id',
        'created'
      )
      .include('game', (game) => kunRequired(game.with(GameRefSelectField)))
      .include('parent', (parent) =>
        parent
          .select('status', 'user_id')
          .include('user', (user) => kunRequired(user.select('name')))
      )
      .include('like_by', (like) => like.count())
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(matched)
  ])

  const comments: UserComment[] = data.map((comment) => {
    // 父评论对 viewer 不可见时不显示引用信息 (待审的只给父评论作者与管理员看, 隐藏的谁都不给)
    const parentVisible =
      !!comment.parent && isContentVisible('comment', comment.parent, viewer)

    return {
      id: comment.id,
      gameUniqueId: comment.game.unique_id,
      content: commentExcerpt(comment, 233),
      like: comment.like_by,
      userId: comment.user_id,
      gameId: comment.game_id,
      resourceId: comment.resource_id,
      gameName: comment.game.name,
      created: toKunIsoDate(comment.created),
      quotedUserUid: parentVisible ? comment.parent?.user_id : undefined,
      quotedUsername: parentVisible ? comment.parent?.user.name : undefined
    }
  })

  return { comments, total }
}
