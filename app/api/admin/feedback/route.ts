import { kunRoute } from '~/app/api/utils/kunRoute'
import { adminFeedbackPaginationSchema } from '~/validations/admin'
import { listFeedback } from '~/server/ticket/feedback'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  input: adminFeedbackPaginationSchema,
  handler: ({ input }) => listFeedback(input)
})
