import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { getGameById } from './get'
import { deleteGameById } from '~/server/game/delete'

const uniqueIdSchema = z.object({
  uniqueId: z.string().min(8).max(8)
})

const gameIdSchema = z.object({
  gameId: kunId('游戏 ID')
})

export const GET = kunRoute.get({
  auth: 'optional',
  input: uniqueIdSchema,
  handler: ({ input, actor }) => getGameById(input, actor)
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  capability: 'galgame.delete',
  audit: ['game.delete'],
  input: gameIdSchema,
  handler: ({ input, actor }) => deleteGameById(input, actor)
})
