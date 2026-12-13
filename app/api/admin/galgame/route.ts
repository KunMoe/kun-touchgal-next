import { kunRoute } from '~/app/api/utils/kunRoute'
import { adminGalgamePaginationSchema } from '~/validations/admin'
import { getGalgame } from './service'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  input: adminGalgamePaginationSchema,
  handler: ({ input }) => getGalgame(input)
})
