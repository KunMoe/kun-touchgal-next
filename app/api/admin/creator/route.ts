import { kunRoute } from '~/app/api/utils/kunRoute'
import { adminPaginationSchema } from '~/validations/admin'
import { listCreatorApplications } from '~/server/ticket/creatorApplication'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  input: adminPaginationSchema,
  handler: ({ input }) => listCreatorApplications(input)
})
