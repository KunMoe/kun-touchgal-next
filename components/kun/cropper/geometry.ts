import { centerCrop, makeAspectCrop } from 'react-image-crop'
import type { PercentCrop } from 'react-image-crop'

// 封面编辑的几何, 纯函数, 在 node 下的 vitest 里覆盖 (__tests__/geometry.test.ts)。
// 导出尺寸只由图片的 natural 尺寸和预算决定, 签名里刻意不收显示尺寸与 devicePixelRatio:
// 导出尺寸被显示状态带偏已经出过两次 (76729eb5 删掉的 DPR 乘子, 打码画布取 CSS 宽度的 P25-02)

export interface KunSize {
  width: number
  height: number
}

// 源区域 (sx, sy, sw, sh) 在 natural 像素坐标里, width / height 是输出画布尺寸
export interface KunCropRegion {
  sx: number
  sy: number
  sw: number
  sh: number
  width: number
  height: number
}

// ctx.setTransform(a, b, c, d, e, f) 的六个参数
export type KunAffine = [number, number, number, number, number, number]

// 客户端预算。原图与服务端 app/api/edit/_upload.ts 的 FULL_BANNER_PLAN 对齐, 封面刻意比它的
// BANNER_PLAN 大; 都不共享常量 (#31 驳回过把这类常量挪进 validations/file.ts)
export const BANNER_EDIT_LIMITS = {
  // 只是上传的尺寸, 服务端再缩到 1280 × 720 (弹窗文案写的是这个)。不要跟着降: 在浏览器里先缩一次
  // 画质更低, 量过的数写在 BANNER_PLAN 旁边
  cropped: { width: 1920, height: 1080 },
  originalMaxEdge: 3840,
  // 打码工作画布。起作用的是长边 3840 (面积因此至多 3840², 已在 iOS Safari 的 canvas 上限
  // 4096² 以内), maxArea 只是兜底。代价: 长边超过 3840 又比 16:9 竖长得多的图, 打码后封面
  // 会低于 1920 宽 (2000×6000 打码后 1152×648, 不打码 1800×1013)
  working: { maxEdge: 3840, maxArea: 16_777_216 },
  // 两张都封顶, 请求体至多约 8 MB, 在 proxy 的 10 MiB 截断以内
  croppedMaxBytes: 4 * 1024 * 1024,
  originalMaxBytes: 4 * 1024 * 1024
} as const

export type KunBannerEditLimits = typeof BANNER_EDIT_LIMITS

// 百分比 crop 只与媒体的宽高比有关, 所以可以直接用 natural 尺寸算, 不必等 <img> 布局
export const centerAspectCrop = (
  mediaWidth: number,
  mediaHeight: number,
  aspect: number,
  widthPercent = 90
) => {
  return centerCrop(
    makeAspectCrop(
      {
        unit: '%',
        width: widthPercent
      },
      aspect,
      mediaWidth,
      mediaHeight
    ),
    mediaWidth,
    mediaHeight
  )
}

// 选框为空 (宽或高为 0) 时 width / height 为 0, 由调用方拒绝
export const resolveCropRegion = (
  crop: PercentCrop,
  natural: KunSize,
  maxOut: KunSize
): KunCropRegion => {
  const sx = (crop.x / 100) * natural.width
  const sy = (crop.y / 100) * natural.height
  const sw = (crop.width / 100) * natural.width
  const sh = (crop.height / 100) * natural.height
  const ratio = Math.min(1, maxOut.width / sw, maxOut.height / sh)

  return {
    sx,
    sy,
    sw,
    sh,
    width: Math.round(sw * ratio),
    height: Math.round(sh * ratio)
  }
}

// 与原 createCroppedImage 同一条变换链: 平移到选框, 绕 natural 中心旋转、缩放 (与 <img> 上
// CSS transform 的默认 transform-origin 一致); 最前面多一层把源区域缩放到输出画布
export const cropTransform = (
  region: KunCropRegion,
  natural: KunSize,
  scale: number,
  rotate: number
): KunAffine => {
  const kx = region.width / region.sw
  const ky = region.height / region.sh
  const rad = (rotate * Math.PI) / 180
  const cos = Math.cos(rad) * scale
  const sin = Math.sin(rad) * scale
  const cx = natural.width / 2
  const cy = natural.height / 2

  return [
    kx * cos,
    ky * sin,
    -kx * sin,
    ky * cos,
    kx * (cx - region.sx - cos * cx + sin * cy),
    ky * (cy - region.sy - sin * cx - cos * cy)
  ]
}

// 等比缩小到长边与面积都不超限, 不放大。floor 之前加的 1e-9 抵消浮点误差
// (6250×5000 缩到长边 3840 时短边算出 3071.9999…, 不加会被 floor 成 3071)
export const fitWithin = (
  size: KunSize,
  limit: { maxEdge: number; maxArea: number }
): KunSize => {
  const ratio = Math.min(
    1,
    limit.maxEdge / Math.max(size.width, size.height),
    Math.sqrt(limit.maxArea / (size.width * size.height))
  )
  if (ratio === 1) {
    return { width: size.width, height: size.height }
  }

  return {
    width: Math.max(1, Math.floor(size.width * ratio + 1e-9)),
    height: Math.max(1, Math.floor(size.height * ratio + 1e-9))
  }
}

// 指针的视口坐标换算到画布后备存储的像素坐标
export const toBackingPoint = (
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  backing: KunSize
): [number, number] => [
  ((clientX - rect.left) * backing.width) / rect.width,
  ((clientY - rect.top) * backing.height) / rect.height
]

// 笔宽与马赛克块大小按 CSS 像素给出 (观感与显示尺寸无关), 换算成后备存储里的整数像素
export const brushToBacking = (
  cssPx: number,
  rectWidth: number,
  backingWidth: number
) => Math.max(1, Math.round((cssPx * backingWidth) / rectWidth))

// 原 mosaicImg 原样迁入: 原地把 imageData 按 mosaicSize 分块取平均, 再提亮 1.2 倍
export const pixelate = (
  imageData: ImageData,
  width: number,
  height: number,
  mosaicSize: number
) => {
  const data = imageData.data

  for (let i = 0; i < height; i += mosaicSize) {
    for (let j = 0; j < width; j += mosaicSize) {
      let totalR = 0
      let totalG = 0
      let totalB = 0
      let totalA = 0
      const pixelIndices: number[] = []

      for (let y = i; y < i + mosaicSize && y < height; y++) {
        for (let x = j; x < j + mosaicSize && x < width; x++) {
          const pixelIndex = (y * width + x) * 4
          pixelIndices.push(pixelIndex)
          totalR += data[pixelIndex]
          totalG += data[pixelIndex + 1]
          totalB += data[pixelIndex + 2]
          totalA += data[pixelIndex + 3]
        }
      }

      const count = pixelIndices.length
      const avgR = totalR / count
      const avgG = totalG / count
      const avgB = totalB / count
      const avgA = totalA / count

      for (const pixelIndex of pixelIndices) {
        const fadeAmount = 1.2

        data[pixelIndex] = avgR * fadeAmount
        data[pixelIndex + 1] = avgG * fadeAmount
        data[pixelIndex + 2] = avgB * fadeAmount
        data[pixelIndex + 3] = avgA
      }
    }
  }

  return imageData
}
