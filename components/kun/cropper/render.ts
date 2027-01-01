import { cropTransform, fitWithin, resolveCropRegion } from './geometry'
import type { KunBannerEditLimits, KunSize } from './geometry'
import type { PercentCrop } from 'react-image-crop'

// 封面编辑的绘制与编码, 只在浏览器里运行; 几何换算在 geometry.ts

// 一次编辑会话的图片源: 每选一次文件分配一个新 id。打码「完成」只换 drawable / url / natural,
// id 不变; 封面与原图都从同一个 drawable 画出
export interface KunEditSource {
  id: number
  // 给 ReactCrop 里的 <img> 显示; 打码回灌后是 drawable 的 object URL
  url: string
  drawable: HTMLImageElement | HTMLCanvasElement
  natural: KunSize
}

// 唯一的提交产物, 两个字段都必填: 调用方拿不到不成对的结果
export interface KunImageEditResult {
  cropped: Blob
  original: Blob
}

// 解码完成才交出: 弹窗打开时 natural 已知, 选框直接从它初始化
export const loadEditSource = async (
  url: string,
  id: number
): Promise<KunEditSource> => {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch {
    // 部分引擎的 decode() 会拒绝 onload 能拿到尺寸的图 (如某些 SVG), 以加载结果为准
    if (!image.complete) {
      throw new Error('图片加载失败, 图片可能已损坏或格式不受支持')
    }
  }
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new Error('图片加载失败, 图片可能已损坏或格式不受支持')
  }

  return {
    id,
    url,
    drawable: image,
    natural: { width: image.naturalWidth, height: image.naturalHeight }
  }
}

export const createKunCanvas = (size: KunSize) => {
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('无法创建 canvas 上下文')
  }
  ctx.imageSmoothingQuality = 'high'
  return { canvas, ctx }
}

// 置 0 让 iOS Safari 及时归还 canvas 内存 (它按总面积设上限)
export const releaseKunCanvas = (canvas: HTMLCanvasElement) => {
  canvas.width = 0
  canvas.height = 0
}

export const canvasToBlob = (
  canvas: HTMLCanvasElement,
  type?: string,
  quality?: number
) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob)
        } else {
          reject(new Error('图片编码失败'))
        }
      },
      type,
      quality
    )
  })

// Safari (含 iOS 上的所有浏览器) 不会把 canvas 编码成 webp, 按规范静默交出 PNG。用 1×1 画布
// 探测一次: 拿全尺寸的编码结果来探测, 在那里每次都要白编一张 3840 级的 PNG
let webpEncoding: Promise<boolean> | undefined
const supportsWebpEncoding = () => {
  webpEncoding ??= (async () => {
    const probe = document.createElement('canvas')
    probe.width = 1
    probe.height = 1
    try {
      return (await canvasToBlob(probe, 'image/webp')).type === 'image/webp'
    } catch {
      return false
    }
  })()
  return webpEncoding
}

// 有损编码: 不支持 webp 时用 jpeg (透明区域会变黑)
const lossyType = async () =>
  (await supportsWebpEncoding()) ? 'image/webp' : 'image/jpeg'

// 封面与原图的编码阶梯 0.85 → 0.7, 仍超预算就拒绝。两张都有上限, 请求体不会逼近 proxy 的
// 10 MiB 截断 (Safari 的 PNG 封面原先没有上限)
const encodeWithinBudget = async (
  canvas: HTMLCanvasElement,
  maxBytes: number,
  label: string
) => {
  const type = await lossyType()
  for (const quality of [0.85, 0.7]) {
    const blob = await canvasToBlob(canvas, type, quality)
    if (blob.size <= maxBytes) {
      return blob
    }
  }

  const limitMb = (maxBytes / 1024 / 1024).toFixed(1)
  throw new Error(`压缩后${label}体积仍超过 ${limitMb} MB, 请选择更小的图片`)
}

// 只给 <img> 显示的预览: 导出另从 drawable 画, 不必无损
export const encodePreview = async (canvas: HTMLCanvasElement) =>
  canvasToBlob(canvas, await lossyType(), 0.92)

// 两张画布先后创建、用完即释放, 峰值只占一张
const drawAndEncode = async (
  size: KunSize,
  draw: (ctx: CanvasRenderingContext2D) => void,
  encode: (canvas: HTMLCanvasElement) => Promise<Blob>
) => {
  const { canvas, ctx } = createKunCanvas(size)
  try {
    draw(ctx)
    return await encode(canvas)
  } finally {
    releaseKunCanvas(canvas)
  }
}

export const renderEditResult = async (
  source: KunEditSource,
  crop: PercentCrop,
  scale: number,
  rotate: number,
  limits: KunBannerEditLimits
): Promise<KunImageEditResult> => {
  const { drawable, natural } = source

  const region = resolveCropRegion(crop, natural, limits.cropped)
  if (region.width < 1 || region.height < 1) {
    throw new Error('请先框选裁剪区域')
  }

  const cropped = await drawAndEncode(
    region,
    (ctx) => {
      ctx.setTransform(...cropTransform(region, natural, scale, rotate))
      ctx.drawImage(drawable, 0, 0, natural.width, natural.height)
    },
    (canvas) => encodeWithinBudget(canvas, limits.croppedMaxBytes, '图片')
  )

  const originalSize = fitWithin(natural, {
    maxEdge: limits.originalMaxEdge,
    maxArea: Infinity
  })
  const original = await drawAndEncode(
    originalSize,
    (ctx) =>
      ctx.drawImage(drawable, 0, 0, originalSize.width, originalSize.height),
    (canvas) => encodeWithinBudget(canvas, limits.originalMaxBytes, '原图')
  )

  return { cropped, original }
}

// 不开裁剪弹窗, 把整张图直接编码 (建档页与重写页的游戏截图): 与封面的原图同一个尺寸上限 (长边 3840)、
// 同一份体积预算与编码阶梯, 只画这一张。服务端从它缩出灯箱大图与页面小图
// (app/api/game/screenshot/_upload.ts), 所以不在这里先缩到页面显示的大小
export const renderWholeImage = async (
  url: string,
  limits: KunBannerEditLimits
): Promise<Blob> => {
  // 不是编辑会话, id 用不上
  const { drawable, natural } = await loadEditSource(url, 0)
  const size = fitWithin(natural, {
    maxEdge: limits.originalMaxEdge,
    maxArea: Infinity
  })

  return drawAndEncode(
    size,
    (ctx) => ctx.drawImage(drawable, 0, 0, size.width, size.height),
    (canvas) => encodeWithinBudget(canvas, limits.originalMaxBytes, '图片')
  )
}
