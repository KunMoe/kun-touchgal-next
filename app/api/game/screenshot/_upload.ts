import {
  ImageRejection,
  admitImage,
  encodeVariants
} from '~/server/image/pipeline'
import type { VariantPlan } from '~/server/image/pipeline'
import type { EncodedGameScreenshot } from '~/server/storage/gameScreenshot'

// 一张截图存两份, 与封面的主图 / 原图大图同一个思路: 页面上的截图格子显示小图, 点开灯箱看大图。
// 页面只送一张整图来 (长边至多 3840, components/kun/cropper/geometry.ts 的
// BANNER_EDIT_LIMITS.originalMaxEdge), 两份都从它缩、不放大; 不像封面那样另收一张, 因为截图不裁剪,
// 两份本来就是同一幅画面。
// - 大图与封面的原图大图 (app/api/edit/_upload.ts 的 FULL_BANNER_PLAN) 同一档, 只是宽高都封顶: 截图有竖图。
// - 小图按截图格子的物理像素取 (components/game/introduction/Screenshots.tsx 的网格, 在浏览器里量的):
//   手机单列 300 到 370 CSS 像素 (3 倍屏约 890 到 1100), 平板两列与桌面三列至多约 370 (2 倍屏约 740)。
// 两份的 quality 都沿用封面主图的档位 (那个文件的 BANNER_PLAN), 没有单独量过
const SCREENSHOT_PLAN = {
  screenshot: { width: 3840, height: 3840, quality: 60, maxMB: 10 },
  miniScreenshot: { width: 960, height: 540, quality: 60, maxMB: 1 }
} as const satisfies VariantPlan<'screenshot' | 'miniScreenshot'>

// 校验与编码不依赖 game id, 在任何写入之前跑完: 返回字符串即错误 (准入 / 编码限流 / 体积超限),
// 那时还没有上传也没有建行。两份在同一个编码槽里先后编。写入归 server/storage/gameScreenshot.ts
export const encodeGameScreenshot = async (
  image: ArrayBuffer
): Promise<EncodedGameScreenshot | string> => {
  const admitted = await admitImage(image)
  if (admitted instanceof ImageRejection) {
    return admitted.message
  }
  const encoded = await encodeVariants(admitted, SCREENSHOT_PLAN)
  if (encoded instanceof ImageRejection) {
    return encoded.message
  }
  return encoded
}
