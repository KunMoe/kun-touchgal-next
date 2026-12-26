import { kunRoute } from '~/app/api/utils/kunRoute'
import { oidcClientResetSecretSchema } from '~/validations/oidc'
import { resetOidcClientSecret } from './service'

export const POST = kunRoute.post({
  auth: 'user',
  capability: 'admin.access',
  audit: ['oidc_client.reset_secret'],
  input: oidcClientResetSecretSchema,
  handler: ({ input, actor }) => resetOidcClientSecret(input.id, actor)
})
