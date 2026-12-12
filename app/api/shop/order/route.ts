import { kunRoute } from '~/app/api/utils/kunRoute'
import { shopOrderListSchema, shopPurchaseSchema } from '~/validations/shop'
import { listShopOrders, purchaseShopOffer } from './service'

export const GET = kunRoute.get({
  auth: 'user',
  input: shopOrderListSchema,
  handler: async ({ input, actor }) => listShopOrders(input, actor.uid)
})

// 不声明 abuse: 每一次成交都由买家自己的萌萌点付钱, 不让别人承担成本
export const POST = kunRoute.post({
  auth: 'user',
  input: shopPurchaseSchema,
  handler: async ({ input, actor }) => purchaseShopOffer(input, actor.uid)
})
