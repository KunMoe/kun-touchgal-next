import 'server-only'

import { getViewerContext } from '~/server/viewer/fromHeaders'
import { getShopPageData } from '~/app/api/shop/_offers'

// 商店页的读取器。会话解析不了 (Redis 或库没答复) 时 viewer() 是 null, 页面按游客降级: 商品照常
// 列出, 不带本人用量。返回的 ShopPageData 里没有兑换码, 码只经购买应答与「我的物品」的请求到达浏览器
export const kunGetActions = async () => {
  const viewer = await (await getViewerContext()).viewer()
  return getShopPageData(viewer?.uid ?? null)
}
