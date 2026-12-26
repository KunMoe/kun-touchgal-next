import { ImageRejection, encodeVariants } from './pipeline'
import type { AdmittedImage, VariantPlan } from './pipeline'

// 封面在列表里用的两张图: 卡片图 (banner-card), 与卡片图取不到时回落的小图 (banner-mini)。上传
// (app/api/edit/_upload.ts) 与存量补图 (migration/backfillGameBannerCard.ts) 共用。
// 卡片都按 16:9 裁切显示, 小图却是整幅缩进 460×259: 竖版封面只剩约 180 宽, 横版在 3 倍屏上也不够。
// 卡片图的 quality 是按 effort 2 (server/image/pipeline.ts) 量的: 59 张站内封面平均 20.8 KB, 小图是
// 21.1 KB; 显示成 544×306 物理像素 (手机两列、3 倍屏), SSIMULACRA2 平均从 42 升到 73
export const GAME_BANNER_LIST_PLAN = {
  miniBanner: { width: 460, height: 259, quality: 60, maxMB: 1.007 },
  cardBanner: {
    fit: 'cover',
    width: 640,
    height: 360,
    quality: 55,
    maxMB: 1.007
  }
} as const satisfies VariantPlan<'miniBanner' | 'cardBanner'>

// 主图本来就装得进小图的框 (站内约四分之一, 多是 460×215 的 Steam 头图): 裁切重编只会丢画质,
// 卡片图直接用主图的内容, 由页面的 object-cover 裁
export const isGameBannerCardAsIs = (
  image: Pick<AdmittedImage, 'width' | 'height'>
) =>
  image.width <= GAME_BANNER_LIST_PLAN.miniBanner.width &&
  image.height <= GAME_BANNER_LIST_PLAN.miniBanner.height

// 存量补图: 从已有的主图 (已编码的 AVIF) 得到卡片图
export const encodeGameBannerCard = async (
  main: Buffer,
  image: AdmittedImage
): Promise<Buffer | ImageRejection> => {
  if (isGameBannerCardAsIs(image)) {
    return main
  }
  const encoded = await encodeVariants(image, {
    cardBanner: GAME_BANNER_LIST_PLAN.cardBanner
  })
  return encoded instanceof ImageRejection ? encoded : encoded.cardBanner
}
