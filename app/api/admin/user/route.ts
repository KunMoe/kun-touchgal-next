import { kunRoute } from '~/app/api/utils/kunRoute'
import {
  adminPatchUserSchema,
  adminUserPaginationSchema
} from '~/validations/admin'
import { userUidSchema } from '~/validations/user'
import { getUserInfo } from './get'
import { updateUser } from './update'
import { deleteAccount } from '~/server/account/deleteAccount'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  input: adminUserPaginationSchema,
  handler: ({ input }) => getUserInfo(input)
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['user.update'],
  input: adminPatchUserSchema,
  handler: ({ input, actor }) => updateUser(input, actor)
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  capability: 'admin.access',
  // 删号分批调用现成的删除服务 (server/account/purgers.ts), 它们各自记在自己的动作名下
  audit: [
    'user.delete_start',
    'user.delete',
    'patch.delete',
    'resource.delete',
    'comment.delete',
    'rating.delete'
  ],
  input: userUidSchema,
  handler: ({ input, actor }) => deleteAccount(input.uid, actor)
})
