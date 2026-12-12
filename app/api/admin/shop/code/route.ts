import { kunRoute } from '~/app/api/utils/kunRoute'
import {
  adminShopCodeClearSchema,
  adminShopCodeImportSchema
} from '~/validations/shop'
import { clearShopCodes, importShopCodes } from './service'

// 不写 maxBytes, 取 JSON 的默认预算 (1 MiB): text 最多 SHOP_LIMITS.importTextMax (260,000) 个字符,
// 解析器认的码只有可见的 ASCII, JSON 里每个字符最多转义成 2 字节 (" 与 \), 换行 \r\n 是 4 字节,
// 合格的整段最坏约 0.52 MB
export const POST = kunRoute.post({
  auth: 'user',
  capability: 'admin.access',
  audit: ['shop_code.import'],
  input: adminShopCodeImportSchema,
  handler: ({ input, actor }) => importShopCodes(input, actor)
})

// 入参在 query 里: ?offerId=1&scope=expired
export const DELETE = kunRoute.delete({
  auth: 'user',
  capability: 'admin.access',
  audit: ['shop_code.clear'],
  input: adminShopCodeClearSchema,
  handler: ({ input, actor }) => clearShopCodes(input, actor)
})
