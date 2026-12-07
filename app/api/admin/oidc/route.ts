import { kunRoute } from '~/app/api/utils/kunRoute'
import {
  oidcClientCreateSchema,
  oidcClientDeleteSchema,
  oidcClientUpdateSchema
} from '~/validations/oidc'
import {
  createOidcClient,
  deleteOidcClient,
  getOidcClients,
  updateOidcClient
} from './service'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  handler: () => getOidcClients()
})

export const POST = kunRoute.post({
  auth: 'user',
  capability: 'admin.access',
  audit: ['oidc_client.create'],
  input: oidcClientCreateSchema,
  handler: ({ input, actor }) => createOidcClient(input, actor)
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['oidc_client.update'],
  input: oidcClientUpdateSchema,
  handler: ({ input, actor }) => updateOidcClient(input, actor)
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  capability: 'admin.access',
  audit: ['oidc_client.delete'],
  input: oidcClientDeleteSchema,
  handler: ({ input, actor }) => deleteOidcClient(input.id, actor)
})
