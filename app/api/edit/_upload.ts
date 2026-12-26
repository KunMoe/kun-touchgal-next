import {
  GAME_BANNER_LIST_PLAN,
  isGameBannerCardAsIs
} from '~/server/image/gameBannerList'
import {
  ImageRejection,
  admitImage,
  encodeVariants
} from '~/server/image/pipeline'
import type { VariantPlan } from '~/server/image/pipeline'
import type { EncodedGameBanner } from '~/server/storage/gameBanner'

// 主图是作品页的封面, 不分设备都下载它: 1280 宽够手机 3 倍屏用, 看原尺寸点开灯箱 (fullBanner)。
// 裁剪弹窗送来的最大是 1920×1080, 由这里缩: 25 张站内大图, 比在浏览器里先缩到 1280 再上传画质略高、
// 体积略小 (SSIMULACRA2 平均 71.6 对 69.7, 62 KB 对 64 KB)
const BANNER_PLAN = {
  banner: { width: 1280, height: 720, quality: 60, maxMB: 5 },
  ...GAME_BANNER_LIST_PLAN
} as const satisfies VariantPlan<'banner' | 'miniBanner' | 'cardBanner'>

const FULL_BANNER_PLAN = {
  fullBanner: { width: 3840, height: null, quality: 60, maxMB: 10 }
} as const satisfies VariantPlan<'fullBanner'>

// 校验与编码不依赖 game id, 建档 (create.ts) 与换封面 (game/banner/route.ts) 都在写入之前
// 先跑完: 这里所有"返回字符串即错误"的路径 (准入 / 编码限流 / 体积超限) 都发生在建行或上传
// 之前, 失败时还没有任何写入. 写入归 server/storage/gameBanner.ts
export const encodeGameBanner = async (
  image: ArrayBuffer,
  originalImage?: ArrayBuffer
): Promise<EncodedGameBanner | string> => {
  const admittedImage = await admitImage(image)
  if (admittedImage instanceof ImageRejection) {
    return admittedImage.message
  }
  const admittedOriginal = originalImage
    ? await admitImage(originalImage)
    : undefined
  if (admittedOriginal instanceof ImageRejection) {
    return admittedOriginal.message
  }

  // 主图与原图各占一个编码槽并行
  const [main, full] = await Promise.all([
    encodeVariants(admittedImage, BANNER_PLAN),
    admittedOriginal
      ? encodeVariants(admittedOriginal, FULL_BANNER_PLAN)
      : undefined
  ])
  if (main instanceof ImageRejection) {
    return main.message
  }
  if (full instanceof ImageRejection) {
    return full.message
  }

  return {
    ...main,
    cardBanner: isGameBannerCardAsIs(admittedImage)
      ? main.banner
      : main.cardBanner,
    fullBanner: full?.fullBanner
  }
}
