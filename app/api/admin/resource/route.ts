import { kunRoute } from '~/app/api/utils/kunRoute'
import {
  adminDeleteResourceSchema,
  adminResourcePaginationSchema
} from '~/validations/admin'
import { getPatchResource } from './get'
import { patchResourceUpdateSchema } from '~/validations/patch'
import { updatePatchResource } from './update'
import { deleteResource } from '~/server/admin/resource/delete'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  input: adminResourcePaginationSchema,
  handler: ({ input }) => getPatchResource(input)
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['resource.update'],
  input: patchResourceUpdateSchema,
  handler: ({ input, actor }) => updatePatchResource(input, actor)
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  capability: 'admin.access',
  audit: ['resource.delete'],
  input: adminDeleteResourceSchema,
  handler: ({ input, actor }) =>
    deleteResource(input, actor, { refundPublishReward: true })
})
