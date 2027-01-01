import { describe, expect, it } from 'vitest'
import {
  avatarLargeUrl,
  bannerVariantUrl,
  gameCardBannerSources,
  gameScreenshotThumbUrl
} from '~/utils/imageVariant'

// 对照组是收进 helper 之前各组件里手写的表达式 (卡片 5 处 mini、详情灯箱 1 处 full、
// 个人主页 1 处大头像), 逐字照抄: helper 的结果必须与它们逐字节相同
const legacyMini = (banner: string) => banner.replace(/\.avif$/, '-mini.avif')
const legacyFull = (banner: string) =>
  banner.replace('banner.avif', 'banner-full.avif')
const legacyAvatarLarge = (avatar: string) => avatar.replace('-mini', '')

const BED = 'https://img.example.test'
const UUID = '0f8c8a8e-3a3b-4c5d-9e6f-1a2b3c4d5e6f'

const banners = [
  `${BED}/patch/1/banner/banner.avif`,
  `${BED}/patch/10/banner/${UUID}/banner.avif`,
  'https://cloud.touchgaloss.com/patch/14038/banner/banner.avif',
  '/touchgal.avif',
  ''
]

const avatars = [
  `${BED}/user/avatar/user_1/avatar-mini.avif?v=1732500000000`,
  `${BED}/user/avatar/user_1/avatar-mini.avif`,
  ''
]

describe('bannerVariantUrl', () => {
  it.each(banners)('mini 与原卡片表达式一致: %s', (banner) => {
    expect(bannerVariantUrl(banner, 'mini')).toBe(legacyMini(banner))
  })

  it.each(banners)('full 与原灯箱表达式一致: %s', (banner) => {
    expect(bannerVariantUrl(banner, 'full')).toBe(legacyFull(banner))
  })

  // 版本目录名里没有 banner.avif, 替换只落在文件名上
  it('版本目录形态只改文件名', () => {
    const pointer = `${BED}/patch/10/banner/${UUID}/banner.avif`
    expect(bannerVariantUrl(pointer, 'mini')).toBe(
      `${BED}/patch/10/banner/${UUID}/banner-mini.avif`
    )
    expect(bannerVariantUrl(pointer, 'card')).toBe(
      `${BED}/patch/10/banner/${UUID}/banner-card.avif`
    )
    expect(bannerVariantUrl(pointer, 'full')).toBe(
      `${BED}/patch/10/banner/${UUID}/banner-full.avif`
    )
  })
})

describe('gameCardBannerSources', () => {
  const pointer = `${BED}/patch/1/banner/banner.avif`

  it('补图完成后: 卡片图 → 小图 → 默认图', () => {
    expect(gameCardBannerSources(pointer, true)).toEqual([
      `${BED}/patch/1/banner/banner-card.avif`,
      `${BED}/patch/1/banner/banner-mini.avif`,
      '/touchgal.avif'
    ])
  })

  // 图床的 404 带一天的缓存, 补图完成之前不能去取卡片图
  it('补图完成前不出现卡片图', () => {
    expect(gameCardBannerSources(pointer, false)).toEqual([
      `${BED}/patch/1/banner/banner-mini.avif`,
      '/touchgal.avif'
    ])
  })

  it.each([true, false])('没有封面时只有默认图 (cardReady: %s)', (ready) => {
    expect(gameCardBannerSources('', ready)).toEqual(['/touchgal.avif'])
  })
})

describe('avatarLargeUrl', () => {
  it.each(avatars)('与原个人主页表达式一致: %s', (avatar) => {
    expect(avatarLargeUrl(avatar)).toBe(legacyAvatarLarge(avatar))
  })
})

describe('gameScreenshotThumbUrl', () => {
  it('两份一起存的截图: 大图的地址推出同一目录下的小图', () => {
    expect(
      gameScreenshotThumbUrl(
        `${BED}/patch/10/screenshot/${UUID}/game-image.avif`
      )
    ).toBe(`${BED}/patch/10/screenshot/${UUID}/game-image-mini.avif`)
  })

  // 没有小图的: 格子里直接用这一张, 不去取一个不存在的地址
  it.each([
    ['只存了一个对象的截图', `${BED}/patch/10/screenshot/${UUID}.avif`],
    ['从简介搬来的更早的图床目录', `${BED}/uploads/20250425165854085.avif`],
    ['外站地址', 'https://other.example.test/screenshot/a/game-image.avif'],
    ['带查询串', `${BED}/patch/10/screenshot/${UUID}/game-image.avif?v=2`],
    ['封面', `${BED}/patch/10/banner/${UUID}/banner.avif`],
    ['空串', '']
  ])('原样返回: %s', (_, url) => {
    expect(gameScreenshotThumbUrl(url)).toBe(url)
  })
})
