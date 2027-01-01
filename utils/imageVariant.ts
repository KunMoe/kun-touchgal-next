// 封面与头像的派生变体按文件名约定与主图放在同一目录 (服务端写入见
// server/storage/imageObjects.ts), 页面只拿到主图地址, 变体地址在这里按同一约定推出来。
// 版本放在路径段 (patch/{id}/banner/{uuid}/banner.avif), 这几条替换对新旧两种形态都成立;
// 不要把版本挪进查询串, 那样 mini 的 `.avif$` 就失配了

// mini 与 card 是列表卡片用的两张图 (server/image/gameBannerList.ts), 卡片经下面的
// gameCardBannerSources 取; full 是带原图上传时才有的大图 (缩小过的老封面是当时的主图),
// 没有时探测会 404, 由调用方回落
export const bannerVariantUrl = (
  pointer: string,
  variant: 'mini' | 'card' | 'full'
) =>
  variant === 'full'
    ? pointer.replace('banner.avif', 'banner-full.avif')
    : pointer.replace(/\.avif$/, `-${variant}.avif`)

// 存量封面的卡片图已在生产补齐 (migration/backfillGameBannerCard.ts, 2026-12-28 预演报「待补 0」), 之后的
// 上传自带它。换到没补过图的桶时先改回 false 再补: 图床对不存在的对象回 404 时带着一天的缓存, 访客与 CDN
// 取过一次, 补上之后还要一天才看得到
const GAME_BANNER_CARD_READY: boolean = true

// 卡片封面依次尝试的地址, 前一个加载失败就换下一个
export const gameCardBannerSources = (
  pointer: string,
  cardReady = GAME_BANNER_CARD_READY
) => [
  ...(pointer && cardReady ? [bannerVariantUrl(pointer, 'card')] : []),
  ...(pointer ? [bannerVariantUrl(pointer, 'mini')] : []),
  '/touchgal.avif'
]

// user.avatar 存的是小图 (avatar-mini.avif), 个人主页要大图
export const avatarLargeUrl = (pointer: string) => pointer.replace('-mini', '')

// 游戏截图: game_screenshot.url 是点开灯箱看的大图, 页面上的截图格子显示同一目录下的小图 (服务端写入见
// server/storage/imageObjects.ts 的 newGameScreenshotSet)。只有两份一起存的截图才有小图, 它的地址以
// /screenshot/{uuid}/game-image.avif 结尾; 只存了一个对象的 (/screenshot/{uuid}.avif) 与从简介搬来的
// 存量地址原样返回, 格子里直接用那一张
const GAME_SCREENSHOT_FULL = /\/screenshot\/[0-9a-f-]{36}\/game-image\.avif$/

export const gameScreenshotThumbUrl = (url: string) =>
  GAME_SCREENSHOT_FULL.test(url) ? url.replace(/\.avif$/, '-mini.avif') : url
