import { kunRoute } from '~/app/api/utils/kunRoute'
import { adminResourceApplyPaginationSchema } from '~/validations/admin'
import { getPatchResourceApply } from './get'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  legacyDeny: { unauthenticated: '未登录', forbidden: '仅超级管理员可访问' },
  input: adminResourceApplyPaginationSchema,
  handler: ({ input }) => getPatchResourceApply(input)
})
