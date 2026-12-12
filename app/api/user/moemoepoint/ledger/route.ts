import { kunRoute } from '~/app/api/utils/kunRoute'
import { getPointLedgerSchema } from '~/validations/user'
import { getPointLedger } from './get'

export const GET = kunRoute.get({
  auth: 'user',
  input: getPointLedgerSchema,
  handler: async ({ input, actor: payload }) =>
    getPointLedger(payload.uid, input)
})
