import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { kunRoute } from '~/app/api/utils/kunRoute'
import {
  gameRatingCreateSchema,
  gameRatingUpdateSchema
} from '~/validations/game'
import { getGameRating, getGameRatingSchema } from './get'
import { createGameRating } from './create'
import { updateGameRating } from './update'
import { deleteGameRating } from './delete'

const ratingIdSchema = z.object({
  ratingId: kunId('评价 ID')
})

export const GET = kunRoute.get({
  auth: 'user',
  input: getGameRatingSchema,
  handler: ({ input, actor }) => getGameRating(input, actor)
})

export const POST = kunRoute.post({
  auth: 'user',
  input: gameRatingCreateSchema,
  abuse: ['content.rating'],
  handler: ({ input, actor }) => createGameRating(input, actor)
})

export const PUT = kunRoute.put({
  auth: 'user',
  input: gameRatingUpdateSchema,
  handler: ({ input, actor }) => updateGameRating(input, actor)
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  input: ratingIdSchema,
  handler: ({ input, actor }) => deleteGameRating(input, actor)
})
