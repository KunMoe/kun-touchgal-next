import { kunRoute } from '~/app/api/utils/kunRoute'
import {
  adminDeleteResourceSchema,
  adminResourcePaginationSchema
} from '~/validations/admin'
import { getGameResource } from './get'
import { gameResourceUpdateSchema } from '~/validations/game'
import { updateGameResource } from './update'
import { deleteResource } from '~/server/admin/resource/delete'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  input: adminResourcePaginationSchema,
  handler: ({ input }) => getGameResource(input)
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['resource.update'],
  input: gameResourceUpdateSchema,
  handler: ({ input, actor }) => updateGameResource(input, actor)
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  capability: 'admin.access',
  audit: ['resource.delete'],
  input: adminDeleteResourceSchema,
  handler: ({ input, actor }) =>
    deleteResource(input, actor, { refundPublishReward: true })
})
