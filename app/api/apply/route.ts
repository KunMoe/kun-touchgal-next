import { kunRoute } from '~/app/api/utils/kunRoute'
import { submitCreatorApplication } from '~/server/ticket/creatorApplication'

export const POST = kunRoute.post({
  auth: 'user',
  handler: ({ actor: payload }) => submitCreatorApplication(payload.uid)
})
