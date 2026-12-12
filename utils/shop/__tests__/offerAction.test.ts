import { describe, expect, it } from 'vitest'
import { getShopOfferAction } from '~/utils/shop/offerAction'
import type { ShopOfferView } from '~/types/api/shop'
import type { ShopOfferViewer } from '~/utils/shop/offerAction'

const offer = (patch: Partial<ShopOfferView> = {}): ShopOfferView => ({
  id: 1,
  title: '兑换码',
  description: '',
  price: 100,
  stock: 3,
  limitQuantity: 1,
  limitPeriod: 'lifetime',
  viewerUsed: 0,
  ...patch
})

const signedIn = (balance: number): ShopOfferViewer => ({
  status: 'authenticated',
  balance
})

describe('getShopOfferAction', () => {
  it('能买: 已登录、有库存、没到限购、余额够', () => {
    expect(getShopOfferAction(offer(), signedIn(100))).toEqual({
      kind: 'purchase',
      label: '购买',
      isDisabled: false
    })
  })

  describe('先后', () => {
    it('售罄压过其余一切 (限购已满、游客、会话未就绪、余额不足)', () => {
      const soldOut = offer({ stock: 0, viewerUsed: 1 })
      for (const viewer of [
        signedIn(0),
        { status: 'guest', balance: 0 },
        { status: 'pending', balance: 0 }
      ] satisfies ShopOfferViewer[]) {
        expect(getShopOfferAction(soldOut, viewer)).toEqual({
          kind: 'soldOut',
          label: '已售罄',
          isDisabled: true
        })
      }
    })

    it('限购已满排在登录与余额之前', () => {
      const full = offer({ limitQuantity: 2, viewerUsed: 2 })
      expect(getShopOfferAction(full, signedIn(0))).toEqual({
        kind: 'limitReached',
        label: '已达限购',
        isDisabled: true
      })
      expect(
        getShopOfferAction(full, { status: 'pending', balance: 0 }).kind
      ).toBe('limitReached')
    })

    it('游客: 登录后购买, 不是禁用态; 排在会话未就绪与余额之前', () => {
      expect(
        getShopOfferAction(offer({ viewerUsed: null }), {
          status: 'guest',
          balance: 0
        })
      ).toEqual({ kind: 'signIn', label: '登录后购买', isDisabled: false })
    })

    it('会话未就绪: 禁用, 文案中性, 不看 store 里的余额', () => {
      for (const balance of [0, 1000]) {
        expect(
          getShopOfferAction(offer(), { status: 'pending', balance })
        ).toEqual({ kind: 'pending', label: '购买', isDisabled: true })
      }
    })

    it('余额不足: 禁用, 带差额', () => {
      expect(getShopOfferAction(offer(), signedIn(37))).toEqual({
        kind: 'insufficient',
        label: '还差 63 点',
        isDisabled: true,
        shortfall: 63
      })
    })

    it('余额为负时差额照算 (余额不设下限)', () => {
      expect(getShopOfferAction(offer(), signedIn(-5))).toMatchObject({
        kind: 'insufficient',
        shortfall: 105
      })
    })
  })

  describe('限购的边界', () => {
    it.each([
      { viewerUsed: 0, limitQuantity: 1, kind: 'purchase' },
      { viewerUsed: 1, limitQuantity: 2, kind: 'purchase' },
      { viewerUsed: 2, limitQuantity: 2, kind: 'limitReached' },
      // 后台把限购调低之后, 已买的可以多于上限
      { viewerUsed: 3, limitQuantity: 2, kind: 'limitReached' }
    ])(
      '已买 $viewerUsed / 限购 $limitQuantity → $kind',
      ({ viewerUsed, limitQuantity, kind }) => {
        expect(
          getShopOfferAction(
            offer({ viewerUsed, limitQuantity }),
            signedIn(100)
          ).kind
        ).toBe(kind)
      }
    )

    it('不限购 (0) 时用量多少都能买', () => {
      expect(
        getShopOfferAction(
          offer({ limitQuantity: 0, viewerUsed: 50 }),
          signedIn(100)
        ).kind
      ).toBe('purchase')
    })

    it('用量未知 (null) 时从不判成已达限购, 交给服务端', () => {
      expect(
        getShopOfferAction(
          offer({ limitQuantity: 1, viewerUsed: null }),
          signedIn(100)
        ).kind
      ).toBe('purchase')
    })
  })

  it('余额恰好等于价格时能买', () => {
    expect(getShopOfferAction(offer({ price: 7 }), signedIn(7)).kind).toBe(
      'purchase'
    )
  })
})
