import { getGameByCompanySchema } from '~/validations/company'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { viewerContextFromRequest } from '~/server/viewer/fromRequest'
import { getGameByCompany } from './service'

export const GET = kunRoute.get({
  auth: 'optional',
  input: getGameByCompanySchema,
  handler: async ({ req, input }) => {
    const view = await viewerContextFromRequest(req).listView()

    return getGameByCompany(input, view)
  }
})
