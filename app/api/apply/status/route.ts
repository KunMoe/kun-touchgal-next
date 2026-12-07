import { kunRoute } from '~/app/api/utils/kunRoute'
import { getCreatorEligibility } from '~/server/ticket/creatorApplication'

export const GET = kunRoute.get({
  auth: 'optional',
  handler: ({ actor: payload }) => getCreatorEligibility(payload?.uid ?? null)
})
