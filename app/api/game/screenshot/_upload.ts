import {
  ImageRejection,
  admitImage,
  encodeVariants
} from '~/server/image/pipeline'
import type { VariantPlan } from '~/server/image/pipeline'

// 一张截图只存这一个对象: 作品页的截图模块与点开的灯箱都用它。页面送来的最大就是 1920×1080
// (components/kun/cropper/geometry.ts 的 BANNER_EDIT_LIMITS.cropped), 这里等比缩进同一个框、不放大。
// quality 沿用封面主图的档位 (app/api/edit/_upload.ts 的 BANNER_PLAN), 没有单独量过
const SCREENSHOT_PLAN = {
  screenshot: { width: 1920, height: 1080, quality: 60, maxMB: 5 }
} as const satisfies VariantPlan<'screenshot'>

// 校验与编码不依赖 game id, 在任何写入之前跑完: 返回字符串即错误 (准入 / 编码限流 / 体积超限),
// 那时还没有上传也没有建行。写入归 server/storage/gameScreenshot.ts
export const encodeGameScreenshot = async (
  image: ArrayBuffer
): Promise<Buffer | string> => {
  const admitted = await admitImage(image)
  if (admitted instanceof ImageRejection) {
    return admitted.message
  }
  const encoded = await encodeVariants(admitted, SCREENSHOT_PLAN)
  if (encoded instanceof ImageRejection) {
    return encoded.message
  }
  return encoded.screenshot
}
