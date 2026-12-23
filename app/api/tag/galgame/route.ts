import { kunRoute } from '~/app/api/utils/kunRoute'
import { getGameByTagSchema } from '~/validations/tag'
import { viewerContextFromRequest } from '~/server/viewer/fromRequest'
import { getGameByTag } from './service'

export const GET = kunRoute.get({
  auth: 'optional',
  input: getGameByTagSchema,
  handler: async ({ req, input }) => {
    const view = await viewerContextFromRequest(req).listView()

    return getGameByTag(input, view)
  }
})
