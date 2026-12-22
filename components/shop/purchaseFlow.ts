import type { ShopOfferView, ShopPurchaseResult } from '~/types/api/shop'

// 商店页购买的状态机: 幂等键、单飞与弹窗该显示什么。纯 TS (仓库没有 DOM 测试层), 组件只接线,
// 用例在 __tests__/purchaseFlow.test.ts。
// 不丢码、不重复扣点靠的是服务端的幂等键 (同一个人同一把键只成交一次, 再发只回原订单):
// 客户端的责任只是「没确认成交之前一直用同一把键重试」

export interface ShopPurchaseBody {
  offerId: number
  price: number
  requestKey: string
}

export type ShopPurchaseSend = (
  body: ShopPurchaseBody
) => Promise<ShopPurchaseResult | string>

// 幂等键: 浏览器的 crypto.randomUUID 只在安全上下文里有 (https 与 localhost), 别处退回
// getRandomValues 拼 32 位十六进制。两种都落在 shopPurchaseSchema 的 [A-Za-z0-9-]{16,64} 里
export const newShopRequestKey = (
  source: Pick<Crypto, 'getRandomValues'> &
    Partial<Pick<Crypto, 'randomUUID'>> = globalThis.crypto
): string => {
  if (typeof source.randomUUID === 'function') {
    return source.randomUUID()
  }
  return Array.from(source.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}

// 键存在 sessionStorage 里, 不在组件里: 应答丢了之后离开商店页、整页刷新, 回来重试仍是同一把键。
// 存储用不了时 (浏览器禁用站点数据则 getter 就抛错, 写满则 setItem 抛错) 退回这份模块级的内存,
// 那时键只活到整页刷新
const keysInMemory = new Map<string, string>()

const readRequestKey = (name: string): string | null => {
  const inMemory = keysInMemory.get(name)
  if (inMemory !== undefined) {
    return inMemory
  }
  try {
    return window.sessionStorage.getItem(name)
  } catch {
    return null
  }
}

const writeRequestKey = (name: string, key: string) => {
  try {
    window.sessionStorage.setItem(name, key)
  } catch {
    keysInMemory.set(name, key)
  }
}

const removeRequestKey = (name: string) => {
  keysInMemory.delete(name)
  try {
    window.sessionStorage.removeItem(name)
  } catch {
    // 存储用不了: 键只在内存里, 上面已经删掉
  }
}

// 带上 uid: 同一个标签页里换了账号, 别把上一个账号还没确认的键结算掉
const requestKeyName = (uid: number, offerId: number) =>
  `kun-shop-request-key:${uid}:${offerId}`

// 每个人每个商品一把键, 第一次要用时才生成。失败 (业务失败、断网、超时、5xx) 一律不换: 那一单可能
// 其实已经成交 (应答丢在路上, 或成交之后的会话失效以 500 逃逸), 用同一把键重试拿回的是原订单
// 而不是第二单。只有拿到成交应答 (含重放) 之后才换, 而且只换成交时用的那一把
export interface ShopRequestKeys {
  keyFor(uid: number, offerId: number): string
  settle(uid: number, offerId: number, usedKey: string): void
}

export const createShopRequestKeys = (
  newKey: () => string = newShopRequestKey
): ShopRequestKeys => ({
  keyFor(uid, offerId) {
    const name = requestKeyName(uid, offerId)
    const current = readRequestKey(name)
    if (current !== null) {
      return current
    }
    const created = newKey()
    writeRequestKey(name, created)
    return created
  },
  settle(uid, offerId, usedKey) {
    const name = requestKeyName(uid, offerId)
    if (readRequestKey(name) === usedKey) {
      removeRequestKey(name)
    }
  }
})

export type ShopPurchaseOutcome =
  | { kind: 'success'; result: ShopPurchaseResult }
  | { kind: 'failure'; offerId: number; message: string }

// send 只该以字符串报失败 (kunFetch 不抛); 万一抛了也按失败收尾、不换键
export const SHOP_PURCHASE_UNKNOWN_FAILURE = '购买请求失败, 请稍后重试'

export interface ShopPurchaseRunner {
  // 在途的那个商品; 没有在途的购买时为 null
  readonly inFlight: number | null
  // 单飞: 已经有一次购买在途时返回 null、不发请求。置位在发请求之前同步完成 (同 utils/kunSubmitGate.ts:
  // 两次按压之间还没有重渲染, 拿 React state 当守卫挡不住), 应答落地 (成功、失败或抛错) 之后才放开
  start(
    uid: number,
    offer: Pick<ShopOfferView, 'id' | 'price'>
  ): Promise<ShopPurchaseOutcome> | null
}

export const createShopPurchaseRunner = (
  send: ShopPurchaseSend,
  keys: ShopRequestKeys = createShopRequestKeys()
): ShopPurchaseRunner => {
  let inFlight: number | null = null

  const run = async (
    uid: number,
    offerId: number,
    price: number
  ): Promise<ShopPurchaseOutcome> => {
    const requestKey = keys.keyFor(uid, offerId)
    try {
      const res = await send({ offerId, price, requestKey })
      if (typeof res === 'string') {
        return { kind: 'failure', offerId, message: res }
      }
      keys.settle(uid, offerId, requestKey)
      return { kind: 'success', result: res }
    } catch {
      return {
        kind: 'failure',
        offerId,
        message: SHOP_PURCHASE_UNKNOWN_FAILURE
      }
    } finally {
      inFlight = null
    }
  }

  return {
    get inFlight() {
      return inFlight
    },
    start(uid, offer) {
      if (inFlight !== null) {
        return null
      }
      inFlight = offer.id
      return run(uid, offer.id, offer.price)
    }
  }
}

// 购买弹窗。offerId 在关上之后仍留着: 退场动画里渲染的是关闭前的内容
export type ShopDialogView =
  | { step: 'confirm'; error: string | null }
  | { step: 'success'; result: ShopPurchaseResult }

export interface ShopDialogState {
  offerId: number | null
  isOpen: boolean
  view: ShopDialogView
}

export const SHOP_DIALOG_CLOSED: ShopDialogState = {
  offerId: null,
  isOpen: false,
  view: { step: 'confirm', error: null }
}

export type ShopDialogEvent =
  | { type: 'open'; offerId: number }
  | { type: 'close' }
  | { type: 'submit' }
  | { type: 'settle'; outcome: ShopPurchaseOutcome }

export const reduceShopDialog = (
  state: ShopDialogState,
  event: ShopDialogEvent
): ShopDialogState => {
  switch (event.type) {
    case 'open':
      return {
        offerId: event.offerId,
        isOpen: true,
        view: { step: 'confirm', error: null }
      }
    case 'close':
      return state.isOpen ? { ...state, isOpen: false } : state
    case 'submit':
      return state.view.step === 'confirm' && state.view.error !== null
        ? { ...state, view: { step: 'confirm', error: null } }
        : state
    case 'settle': {
      // 买家在请求途中关掉弹窗不会取消这次购买 (请求已经发出), 所以结果一律回到弹窗里显示,
      // 关着就重新打开: 成交了, 码就在眼前 (不会因为关过弹窗而看不到刚付了钱的码); 没成交,
      // 原因与「确认购买」(同一把键重试) 也在眼前
      const { outcome } = event
      if (outcome.kind === 'success') {
        return {
          offerId: outcome.result.order.offerId,
          isOpen: true,
          view: { step: 'success', result: outcome.result }
        }
      }
      return {
        offerId: outcome.offerId,
        isOpen: true,
        view: { step: 'confirm', error: outcome.message }
      }
    }
  }
}
