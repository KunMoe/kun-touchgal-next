import { describe, expect, it } from 'vitest'
import {
  buildDlsitePurchaseUrl,
  buildPatchPurchaseLinks,
  buildSteamStoreUrl
} from '~/utils/patch/purchaseLink'

const NO_CONFIG = { couponLink: '', affiliateId: '' }
const CONFIG = {
  couponLink: 'https://www.dlsite.com/home/coupon/=/id/kun',
  affiliateId: 'touchgal'
}

describe('buildDlsitePurchaseUrl', () => {
  it('配置了推广 ID 时拼成约定的推广跳转地址', () => {
    expect(buildDlsitePurchaseUrl('RJ01234567', 'touchgal')).toBe(
      'https://www.dlsite.com/maniax/dlaf/=/t/s/link/work/aid/touchgal/id/RJ01234567.html'
    )
    expect(buildDlsitePurchaseUrl('VJ012345', 'kun_moe-1')).toBe(
      'https://www.dlsite.com/maniax/dlaf/=/t/s/link/work/aid/kun_moe-1/id/VJ012345.html'
    )
  })

  it('没有推广 ID 时退回普通商品页', () => {
    expect(buildDlsitePurchaseUrl('RJ123456', '')).toBe(
      'https://www.dlsite.com/maniax/work/=/product_id/RJ123456.html'
    )
  })

  it('编号与推广 ID 里的路径字符被转义, 改不了路径结构', () => {
    expect(buildDlsitePurchaseUrl('RJ1/../x', 'a/b?c#d')).toBe(
      'https://www.dlsite.com/maniax/dlaf/=/t/s/link/work/aid/a%2Fb%3Fc%23d/id/RJ1%2F..%2Fx.html'
    )
  })
})

describe('buildSteamStoreUrl', () => {
  it('拼成商店页地址', () => {
    expect(buildSteamStoreUrl(1234560)).toBe(
      'https://store.steampowered.com/app/1234560'
    )
  })
})

describe('buildPatchPurchaseLinks', () => {
  it('四项齐全时按 优惠券 > DLsite > Steam > 官方链接 的顺序', () => {
    expect(
      buildPatchPurchaseLinks(
        {
          dlsiteCode: 'RJ01234567',
          steamId: 1234560,
          officialLink: 'https://example.com/buy'
        },
        CONFIG
      )
    ).toEqual([
      { kind: 'coupon', href: 'https://www.dlsite.com/home/coupon/=/id/kun' },
      {
        kind: 'dlsite',
        href: 'https://www.dlsite.com/maniax/dlaf/=/t/s/link/work/aid/touchgal/id/RJ01234567.html'
      },
      { kind: 'steam', href: 'https://store.steampowered.com/app/1234560' },
      { kind: 'official', href: 'https://example.com/buy' }
    ])
  })

  it('没有 DLsite 编号时不出优惠券, 哪怕后台配置了优惠券链接', () => {
    expect(
      buildPatchPurchaseLinks(
        {
          dlsiteCode: null,
          steamId: 1234560,
          officialLink: 'https://example.com/buy'
        },
        CONFIG
      ).map((link) => link.kind)
    ).toEqual(['steam', 'official'])
  })

  it('有 DLsite 编号但后台没配置优惠券链接时只出 DLsite 项', () => {
    expect(
      buildPatchPurchaseLinks(
        { dlsiteCode: 'RJ123456', steamId: null, officialLink: null },
        { couponLink: '', affiliateId: 'touchgal' }
      )
    ).toEqual([
      {
        kind: 'dlsite',
        href: 'https://www.dlsite.com/maniax/dlaf/=/t/s/link/work/aid/touchgal/id/RJ123456.html'
      }
    ])
  })

  it('后台什么都没配置时 DLsite 项指向普通商品页', () => {
    expect(
      buildPatchPurchaseLinks(
        { dlsiteCode: 'RJ123456', steamId: null, officialLink: null },
        NO_CONFIG
      )
    ).toEqual([
      {
        kind: 'dlsite',
        href: 'https://www.dlsite.com/maniax/work/=/product_id/RJ123456.html'
      }
    ])
  })

  it.each([
    ['只有 Steam', { steamId: 730 }, ['steam']],
    ['只有官方链接', { officialLink: 'https://example.com' }, ['official']],
    ['只有 DLsite', { dlsiteCode: 'VJ012345' }, ['coupon', 'dlsite']]
  ])('%s', (_, source, kinds) => {
    expect(
      buildPatchPurchaseLinks(source, CONFIG).map((link) => link.kind)
    ).toEqual(kinds)
  })

  // 调用方据此不渲染按钮。undefined 是发布过渡期里旧构建写的详情缓存 (没有 officialLink 这个键)
  it.each([
    ['全为 null', { dlsiteCode: null, steamId: null, officialLink: null }],
    ['全缺省', {}],
    ['空串与 0', { dlsiteCode: '', steamId: 0, officialLink: '' }],
    ['只有空白', { dlsiteCode: '  ', officialLink: ' \n' }]
  ])('三个字段都没有 (%s) 时返回空数组', (_, source) => {
    expect(buildPatchPurchaseLinks(source, CONFIG)).toEqual([])
  })

  it('字段与配置首尾的空白不进地址', () => {
    expect(
      buildPatchPurchaseLinks(
        { dlsiteCode: ' RJ123456 ', officialLink: ' https://example.com/buy ' },
        { couponLink: ' https://example.com/coupon ', affiliateId: ' kun ' }
      )
    ).toEqual([
      { kind: 'coupon', href: 'https://example.com/coupon' },
      {
        kind: 'dlsite',
        href: 'https://www.dlsite.com/maniax/dlaf/=/t/s/link/work/aid/kun/id/RJ123456.html'
      },
      { kind: 'official', href: 'https://example.com/buy' }
    ])
  })
})
