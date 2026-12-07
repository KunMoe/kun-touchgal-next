import { describe, expect, it } from 'vitest'
import type { PercentCrop } from 'react-image-crop'
import {
  BANNER_EDIT_LIMITS,
  brushToBacking,
  centerAspectCrop,
  cropTransform,
  fitWithin,
  pixelate,
  resolveCropRegion,
  toBackingPoint
} from '~/components/kun/cropper/geometry'
import type { KunAffine, KunSize } from '~/components/kun/cropper/geometry'

const BANNER = 16 / 9

// 确定性的伪随机数, 失败时可复现
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}

const apply = (m: KunAffine, x: number, y: number) => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5]
]

// 参考实现: 逐条照抄原 createCroppedImage 对 ctx 的调用顺序 (每次调用右乘当前矩阵)
const headCropTransform = (
  cropX: number,
  cropY: number,
  natural: KunSize,
  scale: number,
  rotate: number
): KunAffine => {
  let m: KunAffine = [1, 0, 0, 1, 0, 0]
  const multiply = (n: KunAffine) => {
    m = [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5]
    ]
  }
  const translate = (x: number, y: number) => multiply([1, 0, 0, 1, x, y])
  const rotateBy = (rad: number) =>
    multiply([
      Math.cos(rad),
      Math.sin(rad),
      -Math.sin(rad),
      Math.cos(rad),
      0,
      0
    ])
  const scaleBy = (s: number) => multiply([s, 0, 0, s, 0, 0])

  const centerX = natural.width / 2
  const centerY = natural.height / 2
  translate(-cropX, -cropY)
  translate(centerX, centerY)
  rotateBy((rotate * Math.PI) / 180)
  scaleBy(scale)
  translate(-centerX, -centerY)
  return m
}

// 参考实现: 原 utils.ts 的 mosaicImg, 逐字照抄
const headMosaicImg = (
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

const fakeImageData = (width: number, height: number, seed: number) => {
  const random = seeded(seed)
  const data = new Uint8ClampedArray(width * height * 4).map(() =>
    Math.floor(random() * 256)
  )
  return { data, width, height, colorSpace: 'srgb' } as ImageData
}

describe('centerAspectCrop', () => {
  it('百分比选框只与宽高比有关: 用 natural 尺寸算与用显示尺寸算相同', () => {
    expect(centerAspectCrop(1920, 1080, BANNER)).toEqual(
      centerAspectCrop(720, 405, BANNER)
    )
    expect(centerAspectCrop(3000, 2000, BANNER)).toEqual(
      centerAspectCrop(600, 400, BANNER)
    )
  })
})

describe('resolveCropRegion', () => {
  it('默认选框: 1920×1080 的源图得到 1728×972', () => {
    const crop = centerAspectCrop(1920, 1080, BANNER)
    const region = resolveCropRegion(
      crop,
      { width: 1920, height: 1080 },
      BANNER_EDIT_LIMITS.cropped
    )

    expect(region).toMatchObject({ sx: 96, sy: 54, width: 1728, height: 972 })
  })

  it('换成竖图后选框按新图生成, 得到居中的 972×547 (修前沿用旧像素框, 得到带透明带的 2304×1296)', () => {
    const natural = { width: 1080, height: 1920 }
    const crop = centerAspectCrop(natural.width, natural.height, BANNER)
    const region = resolveCropRegion(crop, natural, BANNER_EDIT_LIMITS.cropped)

    expect(region.width).toBe(972)
    expect(region.height).toBe(547)
    expect(region.sx).toBeCloseTo(54, 6)
    expect(region.sy + region.sh / 2).toBeCloseTo(960, 6)
  })

  it('输出封顶 1920×1080, 源区域仍取原图全量像素', () => {
    const natural = { width: 7680, height: 4320 }
    const crop = centerAspectCrop(natural.width, natural.height, BANNER)
    const region = resolveCropRegion(crop, natural, BANNER_EDIT_LIMITS.cropped)

    expect(region.sw).toBeCloseTo(6912, 6)
    expect(region.sh).toBeCloseTo(3888, 6)
    expect(region.width).toBe(1920)
    expect(region.height).toBe(1080)
  })

  it('8000×4500 的源图不再输出 7200×4050', () => {
    const natural = { width: 8000, height: 4500 }
    const crop = centerAspectCrop(natural.width, natural.height, BANNER)
    const region = resolveCropRegion(crop, natural, BANNER_EDIT_LIMITS.cropped)

    expect([region.width, region.height]).toEqual([1920, 1080])
  })

  it('空选框得到 0 尺寸, 交给调用方拒绝', () => {
    const empty: PercentCrop = { unit: '%', x: 30, y: 30, width: 0, height: 0 }
    const region = resolveCropRegion(
      empty,
      { width: 1920, height: 1080 },
      BANNER_EDIT_LIMITS.cropped
    )

    expect(region.width).toBe(0)
    expect(region.height).toBe(0)
  })
})

describe('cropTransform', () => {
  it('不缩放输出时与原 createCroppedImage 的变换链逐点一致', () => {
    const random = seeded(7)
    for (let i = 0; i < 200; i++) {
      const natural = {
        width: 100 + Math.floor(random() * 5000),
        height: 100 + Math.floor(random() * 5000)
      }
      const w = 5 + random() * 95
      const h = 5 + random() * 95
      const crop: PercentCrop = {
        unit: '%',
        x: random() * (100 - w),
        y: random() * (100 - h),
        width: w,
        height: h
      }
      const scale = 0.5 + random() * 2.5
      const rotate = Math.round(random() * 360) - 180
      const region = resolveCropRegion(crop, natural, {
        width: Infinity,
        height: Infinity
      })
      // 原实现的画布就是源区域本身, 没有输出缩放
      const unscaled = { ...region, width: region.sw, height: region.sh }

      const actual = cropTransform(unscaled, natural, scale, rotate)
      const expected = headCropTransform(
        region.sx,
        region.sy,
        natural,
        scale,
        rotate
      )
      for (const [x, y] of [
        [0, 0],
        [natural.width, 0],
        [0, natural.height],
        [natural.width / 3, natural.height / 7]
      ]) {
        const [ax, ay] = apply(actual, x, y)
        const [ex, ey] = apply(expected, x, y)
        expect(ax).toBeCloseTo(ex, 6)
        expect(ay).toBeCloseTo(ey, 6)
      }
    }
  })

  it('封顶时等于先走原变换链、再把源区域缩放到输出画布', () => {
    const natural = { width: 7680, height: 4320 }
    const crop = centerAspectCrop(natural.width, natural.height, BANNER)
    const region = resolveCropRegion(crop, natural, BANNER_EDIT_LIMITS.cropped)
    const actual = cropTransform(region, natural, 1.3, 25)
    const head = headCropTransform(region.sx, region.sy, natural, 1.3, 25)
    const kx = region.width / region.sw
    const ky = region.height / region.sh

    for (const [x, y] of [
      [0, 0],
      [natural.width, natural.height],
      [1234, 567]
    ]) {
      const [ax, ay] = apply(actual, x, y)
      const [hx, hy] = apply(head, x, y)
      expect(ax).toBeCloseTo(hx * kx, 6)
      expect(ay).toBeCloseTo(hy * ky, 6)
    }
  })

  it('选框的四个角落在输出画布的四个角上 (不旋转不缩放)', () => {
    const natural = { width: 4000, height: 3000 }
    const crop: PercentCrop = { unit: '%', x: 10, y: 20, width: 50, height: 25 }
    const region = resolveCropRegion(crop, natural, { width: 800, height: 450 })
    const m = cropTransform(region, natural, 1, 0)

    expect(apply(m, region.sx, region.sy)).toEqual([0, 0])
    const [x, y] = apply(m, region.sx + region.sw, region.sy + region.sh)
    expect(x).toBeCloseTo(region.width, 6)
    expect(y).toBeCloseTo(region.height, 6)
  })
})

describe('fitWithin', () => {
  const working = BANNER_EDIT_LIMITS.working

  it('不放大', () => {
    expect(fitWithin({ width: 720, height: 405 }, working)).toEqual({
      width: 720,
      height: 405
    })
    expect(fitWithin({ width: 3840, height: 2160 }, working)).toEqual({
      width: 3840,
      height: 2160
    })
  })

  it('长边超限时等比缩到 3840, 浮点误差不会少一行', () => {
    expect(fitWithin({ width: 8000, height: 4500 }, working)).toEqual({
      width: 3840,
      height: 2160
    })
    expect(fitWithin({ width: 4500, height: 8000 }, working)).toEqual({
      width: 2160,
      height: 3840
    })
    expect(fitWithin({ width: 6250, height: 5000 }, working)).toEqual({
      width: 3840,
      height: 3072
    })
  })

  it('面积超限时缩到 iOS Safari 的 canvas 上限以内', () => {
    const limit = { maxEdge: 100_000, maxArea: 16_777_216 }
    for (const size of [
      { width: 8000, height: 6000 },
      { width: 5001, height: 4999 },
      { width: 12345, height: 6789 }
    ]) {
      const fitted = fitWithin(size, limit)
      expect(fitted.width * fitted.height).toBeLessThanOrEqual(limit.maxArea)
      expect(fitted.width / fitted.height).toBeCloseTo(
        size.width / size.height,
        2
      )
    }
  })

  it('原图槽长边封顶 3840', () => {
    expect(
      fitWithin(
        { width: 7680, height: 4320 },
        { maxEdge: BANNER_EDIT_LIMITS.originalMaxEdge, maxArea: Infinity }
      )
    ).toEqual({ width: 3840, height: 2160 })
  })
})

describe('打码之后的导出尺寸 (P25-02)', () => {
  it('1920×1080 的源图打码后, 封面 1728×972、原图 1920×1080 (修前为 648×364 与 720×405)', () => {
    // 工作画布取自 natural 与预算, 与弹窗显示宽度无关; 打码「完成」回灌的就是它
    const working = fitWithin(
      { width: 1920, height: 1080 },
      BANNER_EDIT_LIMITS.working
    )
    const crop = centerAspectCrop(working.width, working.height, BANNER)
    const cropped = resolveCropRegion(crop, working, BANNER_EDIT_LIMITS.cropped)
    const original = fitWithin(working, {
      maxEdge: BANNER_EDIT_LIMITS.originalMaxEdge,
      maxArea: Infinity
    })

    expect([cropped.width, cropped.height]).toEqual([1728, 972])
    expect(original).toEqual({ width: 1920, height: 1080 })
  })
})

describe('toBackingPoint / brushToBacking', () => {
  it('视口坐标按显示框与后备存储的比例换算', () => {
    const rect = { left: 100, top: 50, width: 720, height: 405 }
    const backing = { width: 1920, height: 1080 }

    expect(toBackingPoint(100, 50, rect, backing)).toEqual([0, 0])
    expect(toBackingPoint(460, 252.5, rect, backing)).toEqual([960, 540])
    expect(toBackingPoint(820, 455, rect, backing)).toEqual([1920, 1080])
  })

  it('720 宽容器上的 24px 换到 1920 后备存储上是 64px', () => {
    expect(brushToBacking(24, 720, 1920)).toBe(64)
  })

  it('后备存储与显示同宽时不变 (修前的观感), 结果是至少为 1 的整数', () => {
    expect(brushToBacking(24, 720, 720)).toBe(24)
    expect(brushToBacking(16, 719, 1000)).toBe(22)
    expect(brushToBacking(16, 4000, 10)).toBe(1)
  })
})

describe('pixelate', () => {
  it('与原 mosaicImg 逐字节一致', () => {
    for (const [width, height, size, seed] of [
      [97, 61, 24, 1],
      [128, 64, 16, 2],
      [33, 47, 7, 3],
      [5, 5, 48, 4]
    ]) {
      const actual = pixelate(
        fakeImageData(width, height, seed),
        width,
        height,
        size
      )
      const expected = headMosaicImg(
        fakeImageData(width, height, seed),
        width,
        height,
        size
      )
      expect(Buffer.from(actual.data).equals(Buffer.from(expected.data))).toBe(
        true
      )
    }
  })
})
