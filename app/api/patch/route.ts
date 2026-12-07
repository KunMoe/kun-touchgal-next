import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { getPatchById } from './get'
import { deletePatchById } from '~/server/patch/delete'

const uniqueIdSchema = z.object({
  uniqueId: z.string().min(8).max(8)
})

const patchIdSchema = z.object({
  patchId: kunId('游戏 ID')
})

export const GET = kunRoute.get({
  auth: 'optional',
  input: uniqueIdSchema,
  handler: ({ input, actor }) => getPatchById(input, actor)
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  capability: 'galgame.delete',
  audit: ['patch.delete'],
  input: patchIdSchema,
  handler: ({ input, actor }) => deletePatchById(input, actor)
})
