import sharp from 'sharp'
import type { Metadata, ResizeOptions } from 'sharp'

import { kunLog } from '~/lib/log.server'
import { MAX_IMAGE_PIXELS } from '~/validations/file'
import { EncodeBusyError, withEncodeSlot } from './encodeLimit'

// 上传图片的唯一处理管线: 准入 (admitImage) → 规格化编码 (encodeVariants)。额度归
// app/api/utils/imageQuota.ts 的 withDailyImageQuota, key 与 S3 写入归各入口。
// 每一种失败都带出它发生在哪个阶段: 路由据此决定退不退额度, 不再从字符串猜

// billable: 这次失败已经消耗了解码或编码资源, 应归因于输入 (不退额度)。
// 仿照 EncodeBusyError 的先例, 用 instanceof 判别
export class ImageRejection {
  constructor(
    readonly message: string,
    readonly billable: boolean
  ) {}
}

declare const admitted: unique symbol

// 只能由 admitImage 产出: encodeVariants 只收它, 未经准入的字节进不了编码
export interface AdmittedImage {
  readonly [admitted]: true
  readonly input: ArrayBuffer
  readonly width: number
  readonly height: number
}

// 按内容识别的格式 (metadata().format) 只收这几种。AVIF 报 heif 且 compression 为 av1;
// 同样报 heif 的 HEIC (hevc) 不收: 预编译的 libheif 解不了它。SVG 不收: 声明尺寸与渲染开销
// 无关, 1 KB 的嵌套 <use> 能占满编码槽数秒 (9-03 H3)。TIFF 等其余 libvips 能读的格式一并不收。
// 页面上的四个入口都先在浏览器里用 canvas 重编码成 webp (不支持时是 png), 只有直接调接口才会碰到
const admittedFormat = (
  format: string | undefined,
  compression: string | undefined
) => {
  switch (format) {
    case 'jpeg':
    case 'png':
    case 'webp':
    case 'gif':
      return true
    case 'heif':
      return compression === 'av1'
    default:
      return false
  }
}

// 编码前的廉价护栏: metadata() 只读文件头、不解码像素, 用它在真正解码之前拦掉认不出或不收的
// 格式, 以及高压缩比「像素炸弹」(声明尺寸巨大、压缩后体积却很小的图), 避免 ≤10MB 的上传解码
// 成近 GB 级位图。所有拒绝都发生在进编码槽、扣额度之前。动图只解第一帧, 像素数按单帧算
export const admitImage = async (
  input: ArrayBuffer
): Promise<AdmittedImage | ImageRejection> => {
  if (input.byteLength === 0) {
    return new ImageRejection('上传文件不能为空', false)
  }
  let metadata: Metadata
  try {
    // 只读文件头。关掉 sharp 默认的约 268MP 上限: 否则声明尺寸更大的炸弹在这一步就抛错, 被当成
    // 认不出的文件, 而不是落到下面的像素检查
    metadata = await sharp(input, { limitInputPixels: false }).metadata()
  } catch {
    return new ImageRejection('无法识别的图片文件', false)
  }
  const { format, compression, width, height } = metadata
  if (!admittedFormat(format, compression)) {
    return new ImageRejection(
      '不支持该图片格式, 仅支持 jpg、png、webp、avif、gif',
      false
    )
  }
  if (!width || !height) {
    return new ImageRejection('无法解析图片尺寸', false)
  }
  if (width * height > MAX_IMAGE_PIXELS) {
    return new ImageRejection('图片尺寸过大', false)
  }
  return { input, width, height } as AdmittedImage
}

// 一个变体, 编成 AVIF, 不放大。默认等比缩进 width × height 之内 (height 为 null 时只限宽);
// fit: 'cover' 居中裁成 width × height 的比例, 原图不够大时按同一比例缩小输出 (coverSize)。
// maxMB 必填: 每个变体都有体积上限, 漏检写不出来
export type VariantSpec = {
  readonly quality: number
  readonly maxMB: number
} & (
  | {
      readonly fit?: undefined
      readonly width: number
      readonly height: number | null
    }
  | { readonly fit: 'cover'; readonly width: number; readonly height: number }
)

export type VariantPlan<K extends string> = Readonly<Record<K, VariantSpec>>

const BYTES_PER_MB = 1024 * 1024

// 原图够不到 width × height 时, sharp 的 withoutEnlargement 只裁超出的那一边, 出来的不是要的比例。
// 先把框等比缩到原图装得下再裁
const coverSize = (image: AdmittedImage, width: number, height: number) => {
  const scale = Math.min(1, image.width / width, image.height / height)
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale)
  }
}

const resizeOptions = (
  image: AdmittedImage,
  spec: VariantSpec
): ResizeOptions =>
  spec.fit === 'cover'
    ? { fit: 'cover', ...coverSize(image, spec.width, spec.height) }
    : { fit: 'inside', width: spec.width, height: spec.height ?? undefined }

// sharp 默认是 4。取 2 是拿一点体积和画质换编码时间: 15 张 1920 宽的站内公开图, 单线程、q60, 每张 CPU
// 中位数从 4.5 秒降到 0.65 秒, 体积大 7%, SSIMULACRA2 从 81.8 变为 79.7 (sharp 0.35.6)。同一个
// quality 在不同档位下画质不同, 改这里要连各入口 _upload.ts 里的 quality 一起重新量
const AVIF_EFFORT = 2

// 一次调用只占一个编码槽 (有界队列, 满或排队超时即拒绝), 槽内逐个变体从原始字节独立解码。
// 排队忙不计费; 解码失败与编码后超限计费 (已经花了解码成本, 退额度就能无限重放)。
// 不复用 .raw() 中间结果: 8-bit 非预乘中转对带 alpha 的图有损 (sharp-raw-roundtrip-alpha-lossy)。
// 要并行就调用两次 (封面的主图与原图), 不加槽位开关
export const encodeVariants = async <K extends string>(
  image: AdmittedImage,
  plan: VariantPlan<K>
): Promise<Record<K, Buffer> | ImageRejection> => {
  try {
    return await withEncodeSlot(async () => {
      const encoded = {} as Record<K, Buffer>
      for (const name of Object.keys(plan) as K[]) {
        const { quality, maxMB } = plan[name]
        const buffer = await sharp(image.input, {
          limitInputPixels: MAX_IMAGE_PIXELS
        })
          .resize({
            ...resizeOptions(image, plan[name]),
            withoutEnlargement: true
          })
          .avif({ quality, effort: AVIF_EFFORT })
          .toBuffer()
        if (buffer.length > maxMB * BYTES_PER_MB) {
          return new ImageRejection('图片体积过大', true)
        }
        encoded[name] = buffer
      }
      return encoded
    })
  } catch (error) {
    if (error instanceof EncodeBusyError) {
      return new ImageRejection(error.message, false)
    }
    // 槽里只有 sharp: 文件头通过了准入、像素数据解不开 (截断、损坏), 或编码器拒绝输出 (如只限宽的
    // 原图变体高过 AVIF 的尺寸上限)。成本已经花了, 计费; 分不清输入问题与服务端故障, 留日志
    kunLog('image.encode_failed', {}, error)
    return new ImageRejection('图片已损坏或无法处理', true)
  }
}
