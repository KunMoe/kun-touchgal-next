import * as z from 'zod'
import { and } from '@prisma/orm-postgres/orm-client'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { adminCommentPaginationSchema } from '~/validations/admin'
import { containsPattern } from '~/server/db/likePattern'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate } from '~/utils/isoDate'
import { commentExcerpt } from '~/server/game/comment/html'
import type { AdminComment } from '~/types/api/admin'
import { GameRefSelectField } from '~/constants/api/select'

// 后台评论列表里的摘要。编辑之后的响应 (update.ts) 用同一个函数算, 前端原样换进列表
export const adminCommentExcerpt = (
  row: Parameters<typeof commentExcerpt>[0]
) => commentExcerpt(row, 233)

export const getComment = async (
  input: z.infer<typeof adminCommentPaginationSchema>
) => {
  const { search, searchType, userId } = input
  const normalizedSearch = search?.trim()

  const matched = prisma.orm.public.game_comment.where((comment) => {
    if (searchType === 'user' && userId) {
      return comment.user_id.eq(userId)
    }

    return normalizedSearch
      ? comment.content.ilike(containsPattern(normalizedSearch))
      : and()
  })

  const [data, total] = await Promise.all([
    matched
      .include('game', (game) => kunRequired(game.with(GameRefSelectField)))
      .include('user', (user) =>
        kunRequired(user.select('id', 'name', 'avatar'))
      )
      .include('resource', (resource) => resource.select('id', 'status'))
      .include('like_by', (like) => like.count())
      // 只按主键排: created 没有单独的索引, 按它排每页都要排序整张 game_comment; id 自增, 与 created 同序
      .with(kunPageSlice(input, [{ id: 'desc' }]))
      .all(),
    kunCount(matched)
  ])

  const comments: AdminComment[] = data.map((comment) => ({
    id: comment.id,
    uniqueId: comment.game.unique_id,
    user: comment.user,
    content: adminCommentExcerpt(comment),
    gameName: comment.game.name,
    gameId: comment.game_id,
    resource: comment.resource,
    like: comment.like_by,
    status: comment.status,
    created: toKunIsoDate(comment.created)
  }))

  return { comments, total }
}
