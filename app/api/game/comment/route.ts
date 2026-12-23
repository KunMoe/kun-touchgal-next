import { kunRoute } from '~/app/api/utils/kunRoute'
import {
  gameCommentCreateSchema,
  gameCommentUpdateSchema,
  getGameCommentSchema
} from '~/validations/game'
import { getGameComment } from './get'
import { createGameComment } from './create'
import { updateComment } from './update'
import { deleteComment } from './delete'
import * as z from 'zod'
import { kunId } from '~/validations/primitives'

const commentIdSchema = z.object({
  commentId: kunId('评论 ID')
})

export const GET = kunRoute.get({
  auth: 'user',
  legacyDeny: { unauthenticated: '用户登录失效' },
  input: getGameCommentSchema,
  handler: ({ input, actor }) => getGameComment(input, actor)
})

export const POST = kunRoute.post({
  auth: 'user',
  input: gameCommentCreateSchema,
  abuse: ['content.comment'],
  handler: ({ input, actor }) => createGameComment(input, actor)
})

export const PUT = kunRoute.put({
  auth: 'user',
  input: gameCommentUpdateSchema,
  handler: ({ input, actor }) => updateComment(input, actor)
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  input: commentIdSchema,
  handler: ({ input, actor }) => deleteComment(input, actor)
})
