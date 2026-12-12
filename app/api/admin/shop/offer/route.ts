import { kunRoute } from '~/app/api/utils/kunRoute'
import {
  adminShopOfferCreateSchema,
  adminShopOfferUpdateSchema
} from '~/validations/shop'
import { listAdminShopOffers } from '~/app/api/admin/shop/_offers'
import { createShopOffer, updateShopOffer } from './service'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  handler: () => listAdminShopOffers()
})

export const POST = kunRoute.post({
  auth: 'user',
  capability: 'admin.access',
  audit: ['shop_offer.create'],
  input: adminShopOfferCreateSchema,
  handler: ({ input, actor }) => createShopOffer(input, actor)
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['shop_offer.update'],
  input: adminShopOfferUpdateSchema,
  handler: ({ input, actor }) => updateShopOffer(input, actor)
})
