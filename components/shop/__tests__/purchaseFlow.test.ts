import { describe, expect, it, vi } from 'vitest'
import { shopPurchaseSchema } from '~/validations/shop'
import {
  SHOP_DIALOG_CLOSED,
  SHOP_PURCHASE_UNKNOWN_FAILURE,
  createShopPurchaseRunner,
  createShopRequestKeys,
  newShopRequestKey,
  reduceShopDialog
} from '../purchaseFlow'
import { toKunIsoDate } from '~/utils/isoDate'
import type { ShopPurchaseBody, ShopPurchaseOutcome } from '../purchaseFlow'
import type { ShopOfferView, ShopPurchaseResult } from '~/types/api/shop'

const offer = (id: number, price = 30): ShopOfferView => ({
  id,
  title: `商品 ${id}`,
  description: '',
  price,
  stock: 5,
  limitQuantity: 0,
  limitPeriod: 'lifetime',
  viewerUsed: 0
})

const result = (
  offerId: number,
  replayed = false,
  price = 30
): ShopPurchaseResult => ({
  order: {
    id: 900 + offerId,
    offerId,
    offerTitle: `商品 ${offerId}`,
    price,
    code: `CODE-${offerId}`,
    codeExpiresAt: null,
    created: toKunIsoDate(new Date('2026-12-12T06:00:00.000Z'))
  },
  offer: { ...offer(offerId, price), stock: 4, viewerUsed: 1 },
  replayed
})

// 按顺序发出的键, 便于断言「同一把」与「换了一把」
const sequentialKeys = () => {
  let n = 0
  return () => `key-${String(++n).padStart(16, '0')}`
}

const deferred = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

const NETWORK_FAILURE = '网络连接失败, 请检查网络后重试'

describe('newShopRequestKey', () => {
  it('浏览器给 randomUUID 时用它, 结果过得了购买接口的键格式', () => {
    const key = newShopRequestKey()
    expect(shopPurchaseSchema.shape.requestKey.safeParse(key).success).toBe(
      true
    )
  })

  it('非安全上下文没有 randomUUID 时退回 getRandomValues, 格式同样合格且每次不同', () => {
    const source = {
      getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto)
    }
    const a = newShopRequestKey(source)
    const b = newShopRequestKey(source)
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(a).not.toBe(b)
    expect(shopPurchaseSchema.shape.requestKey.safeParse(a).success).toBe(true)
  })
})

describe('createShopRequestKeys', () => {
  it('每个商品一把, 第一次要用时才生成, 之后一直是同一把', () => {
    const newKey = vi.fn(sequentialKeys())
    const keys = createShopRequestKeys(newKey)
    expect(newKey).not.toHaveBeenCalled()
    const first = keys.keyFor(1)
    expect(keys.keyFor(1)).toBe(first)
    expect(keys.keyFor(2)).not.toBe(first)
    expect(newKey).toHaveBeenCalledTimes(2)
  })

  it('成交之后换掉: 下一次拿到的是新键, 别的商品的键不动', () => {
    const keys = createShopRequestKeys(sequentialKeys())
    const first = keys.keyFor(1)
    const other = keys.keyFor(2)
    keys.settle(1, first)
    expect(keys.keyFor(1)).not.toBe(first)
    expect(keys.keyFor(2)).toBe(other)
  })

  it('只换成交时用的那一把: 拿着旧键来结算不会带走已经换上的新键', () => {
    const keys = createShopRequestKeys(sequentialKeys())
    const first = keys.keyFor(1)
    keys.settle(1, first)
    const second = keys.keyFor(1)
    keys.settle(1, first)
    expect(keys.keyFor(1)).toBe(second)
  })
})

describe('createShopPurchaseRunner', () => {
  it('发出的请求带着看到的价格与这个商品的键', async () => {
    const send = vi.fn(async (_body: ShopPurchaseBody) => result(1))
    const runner = createShopPurchaseRunner(
      send,
      createShopRequestKeys(sequentialKeys())
    )
    await runner.start(offer(1, 30))
    expect(send).toHaveBeenCalledWith({
      offerId: 1,
      price: 30,
      requestKey: 'key-0000000000000001'
    })
  })

  it('业务失败、断网、5xx 之后重试用同一把键; 成交 (含重放) 之后才换', async () => {
    const responses: Array<ShopPurchaseResult | string> = [
      '萌萌点不足',
      NETWORK_FAILURE,
      '服务暂时不可用, 请稍后重试 (HTTP 500)',
      result(1, true),
      result(1)
    ]
    const send = vi.fn(
      async (_body: ShopPurchaseBody) => responses.shift() ?? '没有更多应答'
    )
    const runner = createShopPurchaseRunner(
      send,
      createShopRequestKeys(sequentialKeys())
    )

    const outcomes: ShopPurchaseOutcome[] = []
    for (let i = 0; i < 5; i++) {
      const pending = runner.start(offer(1))
      expect(pending).not.toBeNull()
      outcomes.push(await pending!)
    }

    expect(send.mock.calls.map(([body]) => body.requestKey)).toEqual([
      'key-0000000000000001',
      'key-0000000000000001',
      'key-0000000000000001',
      'key-0000000000000001',
      'key-0000000000000002'
    ])
    expect(outcomes.map((outcome) => outcome.kind)).toEqual([
      'failure',
      'failure',
      'failure',
      'success',
      'success'
    ])
    expect(outcomes[1]).toEqual({
      kind: 'failure',
      offerId: 1,
      message: NETWORK_FAILURE
    })
  })

  it('单飞: 一次购买在途时再开始不发请求; 落地之后才放开', async () => {
    const first = deferred<ShopPurchaseResult | string>()
    const send = vi.fn((_body: ShopPurchaseBody) => first.promise)
    const runner = createShopPurchaseRunner(send)

    const pending = runner.start(offer(1))
    expect(pending).not.toBeNull()
    expect(runner.inFlight).toBe(1)
    expect(runner.start(offer(1))).toBeNull()
    expect(runner.start(offer(2))).toBeNull()
    expect(send).toHaveBeenCalledTimes(1)

    first.resolve(result(1))
    await pending
    expect(runner.inFlight).toBeNull()
    send.mockResolvedValueOnce(result(2))
    expect(runner.start(offer(2))).not.toBeNull()
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('send 抛错时按失败收尾: 放开单飞, 键不换', async () => {
    const send = vi
      .fn<(body: ShopPurchaseBody) => Promise<ShopPurchaseResult | string>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(result(1))
    const runner = createShopPurchaseRunner(
      send,
      createShopRequestKeys(sequentialKeys())
    )

    await expect(runner.start(offer(1))).resolves.toEqual({
      kind: 'failure',
      offerId: 1,
      message: SHOP_PURCHASE_UNKNOWN_FAILURE
    })
    expect(runner.inFlight).toBeNull()
    await runner.start(offer(1))
    expect(send.mock.calls[1][0].requestKey).toBe(
      send.mock.calls[0][0].requestKey
    )
  })

  it('每个成交应答只出一次成功: 一次请求一个结果', async () => {
    const send = vi.fn(async (_body: ShopPurchaseBody) => result(1))
    const runner = createShopPurchaseRunner(send)
    const outcome = await runner.start(offer(1))
    expect(outcome).toEqual({ kind: 'success', result: result(1) })
  })
})

describe('reduceShopDialog', () => {
  const opened = reduceShopDialog(SHOP_DIALOG_CLOSED, {
    type: 'open',
    offerId: 1
  })

  it('打开是确认页, 不带上一次的错误', () => {
    const failed = reduceShopDialog(opened, {
      type: 'settle',
      outcome: { kind: 'failure', offerId: 1, message: '已售罄' }
    })
    expect(
      reduceShopDialog(reduceShopDialog(failed, { type: 'close' }), {
        type: 'open',
        offerId: 1
      })
    ).toEqual({
      offerId: 1,
      isOpen: true,
      view: { step: 'confirm', error: null }
    })
  })

  it('关上只改开合, 内容留着给退场动画', () => {
    expect(reduceShopDialog(opened, { type: 'close' })).toEqual({
      ...opened,
      isOpen: false
    })
  })

  it('提交清掉上一次的错误', () => {
    const failed = reduceShopDialog(opened, {
      type: 'settle',
      outcome: { kind: 'failure', offerId: 1, message: NETWORK_FAILURE }
    })
    expect(reduceShopDialog(failed, { type: 'submit' }).view).toEqual({
      step: 'confirm',
      error: null
    })
  })

  it('失败写进弹窗, 弹窗留着可以重试或关闭', () => {
    expect(
      reduceShopDialog(opened, {
        type: 'settle',
        outcome: { kind: 'failure', offerId: 1, message: '萌萌点不足' }
      })
    ).toEqual({
      offerId: 1,
      isOpen: true,
      view: { step: 'confirm', error: '萌萌点不足' }
    })
  })

  it('成交是成功页, 不自动关闭; 重放与首次成交一样', () => {
    for (const replayed of [false, true]) {
      const settled = reduceShopDialog(opened, {
        type: 'settle',
        outcome: { kind: 'success', result: result(1, replayed) }
      })
      expect(settled).toEqual({
        offerId: 1,
        isOpen: true,
        view: { step: 'success', result: result(1, replayed) }
      })
    }
  })

  it('请求途中关掉了弹窗: 成交后重新打开成功页, 码不会看不到', () => {
    const closed = reduceShopDialog(
      reduceShopDialog(opened, { type: 'submit' }),
      { type: 'close' }
    )
    const settled = reduceShopDialog(closed, {
      type: 'settle',
      outcome: { kind: 'success', result: result(1) }
    })
    expect(settled.isOpen).toBe(true)
    expect(settled.view).toEqual({ step: 'success', result: result(1) })
  })

  it('请求途中关掉了弹窗: 失败也重新打开, 带着原因', () => {
    const closed = reduceShopDialog(opened, { type: 'close' })
    expect(
      reduceShopDialog(closed, {
        type: 'settle',
        outcome: { kind: 'failure', offerId: 1, message: NETWORK_FAILURE }
      })
    ).toEqual({
      offerId: 1,
      isOpen: true,
      view: { step: 'confirm', error: NETWORK_FAILURE }
    })
  })
})
