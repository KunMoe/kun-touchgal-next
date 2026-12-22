import type { KunSessionStatus } from '~/store/userStore'
import type { ShopOfferView } from '~/types/api/shop'

// 商品卡片上那个按钮的状态。纯函数, 卡片按 kind 分支渲染。下单时服务端把这里的每一条都
// 再判一次 (app/api/shop/order/service.ts), 这里只决定按钮怎么显示, 不是安全边界。
// 先后有讲究:
// - 售罄与限购已满是商品与这个访客的事实, 登录之后也买不了, 所以排在「登录后购买」之前。
//   viewerUsed 为 null (页面按游客渲染) 时不知道用量, 不判限购, 交给服务端
// - 会话还没判定 (pending) 时 store 里的余额不可信, 所以余额排在会话之后
export type ShopOfferAction =
  | { kind: 'soldOut'; label: string; isDisabled: true }
  | { kind: 'limitReached'; label: string; isDisabled: true }
  // 点了去登录页 (buildKunLoginHref), 不是禁用态
  | { kind: 'signIn'; label: string; isDisabled: false }
  // 会话未就绪: 禁用, 文案保持中性, 判定之后再变成下面两种之一
  | { kind: 'pending'; label: string; isDisabled: true }
  | { kind: 'insufficient'; label: string; isDisabled: true; shortfall: number }
  | { kind: 'purchase'; label: string; isDisabled: false }

export interface ShopOfferViewer {
  status: KunSessionStatus
  // 访客当前的萌萌点 (userStore 的 user.moemoepoint, 进商店时由服务端读到的余额校正)
  balance: number
}

export const getShopOfferAction = (
  offer: ShopOfferView,
  viewer: ShopOfferViewer
): ShopOfferAction => {
  if (offer.stock <= 0) {
    return { kind: 'soldOut', label: '已售罄', isDisabled: true }
  }
  if (
    offer.limitQuantity > 0 &&
    offer.viewerUsed !== null &&
    offer.viewerUsed >= offer.limitQuantity
  ) {
    return { kind: 'limitReached', label: '已达限购', isDisabled: true }
  }
  if (viewer.status === 'guest') {
    return { kind: 'signIn', label: '登录后购买', isDisabled: false }
  }
  if (viewer.status === 'pending') {
    return { kind: 'pending', label: '购买', isDisabled: true }
  }
  if (viewer.balance < offer.price) {
    const shortfall = offer.price - viewer.balance
    return {
      kind: 'insufficient',
      label: `还差 ${shortfall} 点`,
      isDisabled: true,
      shortfall
    }
  }
  return { kind: 'purchase', label: '购买', isDisabled: false }
}
