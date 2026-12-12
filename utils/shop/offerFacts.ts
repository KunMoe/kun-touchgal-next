import { SHOP_LIMIT_PERIOD_LABEL } from '~/constants/shop'
import type { ShopOfferView } from '~/types/api/shop'

// 商品卡片的事实行: 按显示顺序给出各段, 由卡片用分隔符连起来。纯函数。
// 「已购 a / N」只给有限购的商品、且只在知道用量时给 (游客的 viewerUsed 是 null, 不显示成 0);
// 每月限购的用量是本站点月的, 与前一段「每月限购 N」连着读
export const getShopOfferFacts = (offer: ShopOfferView): string[] => {
  const facts = [`剩余 ${offer.stock}`]
  if (offer.limitQuantity <= 0) {
    facts.push('不限购')
    return facts
  }
  facts.push(
    `${SHOP_LIMIT_PERIOD_LABEL[offer.limitPeriod]} ${offer.limitQuantity}`
  )
  if (offer.viewerUsed !== null) {
    facts.push(`已购 ${offer.viewerUsed} / ${offer.limitQuantity}`)
  }
  return facts
}
