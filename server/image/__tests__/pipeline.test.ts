import { describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'
import {
  ImageRejection,
  admitImage,
  encodeVariants
} from '~/server/image/pipeline'
import {
  createDeclaredHugePng,
  createDisguisedSvg,
  createGarbage,
  createHeic,
  createPixelBomb,
  createPng,
  createSvg,
  createTiff,
  createTruncatedPng,
  saturateEncodeQueue
} from './_fixtures'

const admit = async (input: ArrayBuffer) => {
  const image = await admitImage(input)
  if (image instanceof ImageRejection) {
    throw new Error(image.message)
  }
  return image
}

describe('admitImage', () => {
  it('空文件拒绝', async () => {
    expect(await admitImage(new ArrayBuffer(0))).toEqual(
      new ImageRejection('上传文件不能为空', false)
    )
  })

  const UNSUPPORTED = new ImageRejection(
    '不支持该图片格式, 仅支持 jpg、png、webp、avif、gif',
    false
  )

  const encodeAs = async (format: 'jpeg' | 'png' | 'webp' | 'avif' | 'gif') => {
    const buf = await sharp({
      create: { width: 64, height: 48, channels: 4, background: '#33669980' }
    })
      [format]()
      .toBuffer()
    return buf.buffer.slice(
      buf.byteOffset,
      buf.byteOffset + buf.byteLength
    ) as ArrayBuffer
  }

  it.each(['jpeg', 'png', 'webp', 'avif', 'gif'] as const)(
    '%s 放行 (AVIF 按内容识别报 heif + av1)',
    async (format) => {
      const image = await admitImage(await encodeAs(format))
      expect(image).not.toBeInstanceOf(ImageRejection)
    }
  )

  it.each([
    ['svg', createSvg],
    ['以 ftypavif 字样开头的 svg', createDisguisedSvg],
    ['heif + hevc (HEIC)', createHeic],
    ['tiff', createTiff]
  ])('%s 拒绝, 不计费', async (_name, create) => {
    expect(await admitImage(await create())).toEqual(UNSUPPORTED)
  })

  it('认不出的字节拒绝, 不抛错', async () => {
    expect(await admitImage(createGarbage())).toEqual(
      new ImageRejection('无法识别的图片文件', false)
    )
  })

  it('像素数超过上限时拒绝, 不计费', async () => {
    expect(await admitImage(await createPixelBomb())).toEqual(
      new ImageRejection('图片尺寸过大', false)
    )
  }, 30000)

  it('声明尺寸超过 sharp 默认输入上限的炸弹同样按尺寸拒绝', async () => {
    expect(await admitImage(createDeclaredHugePng())).toEqual(
      new ImageRejection('图片尺寸过大', false)
    )
  })

  it('放行时带出原始字节与尺寸', async () => {
    const input = await createPng(320, 200)
    const image = await admit(input)
    expect(image.input).toBe(input)
    expect([image.width, image.height]).toEqual([320, 200])
  })
})

describe('encodeVariants', () => {
  it('每个变体等比缩进各自的框内、不放大, 编成 AVIF', async () => {
    const image = await admit(await createPng(1000, 500))
    const res = await encodeVariants(image, {
      small: { width: 100, height: 100, quality: 50, maxMB: 1 },
      wide: { width: 3840, height: null, quality: 50, maxMB: 1 }
    })
    if (res instanceof ImageRejection) {
      throw new Error(res.message)
    }
    const small = await sharp(res.small).metadata()
    const wide = await sharp(res.wide).metadata()
    expect([small.format, small.width, small.height]).toEqual(['heif', 100, 50])
    expect([wide.width, wide.height]).toEqual([1000, 500])
  })

  // 原图不够大时仍是要的比例, 不放大; 单靠 withoutEnlargement 的话竖图会裁成 496×360
  it.each([
    ['够大的横图', 1920, 1080, 640, 360],
    ['够大的竖图', 1000, 1400, 640, 360],
    ['不够宽的竖图', 496, 700, 496, 279],
    ['不够高的横图', 1000, 200, 356, 200],
    ['极扁的图', 3900, 1, 2, 1]
  ])(
    "fit: 'cover' 裁成要的比例: %s",
    async (_label, width, height, outWidth, outHeight) => {
      const image = await admit(await createPng(width, height))
      const res = await encodeVariants(image, {
        card: { fit: 'cover', width: 640, height: 360, quality: 50, maxMB: 1 }
      })
      if (res instanceof ImageRejection) {
        throw new Error(res.message)
      }
      const card = await sharp(res.card).metadata()
      expect([card.width, card.height]).toEqual([outWidth, outHeight])
    }
  )

  it("fit: 'cover' 裁的是中间", async () => {
    // 左右各 100 宽的红边, 中间 200×200 的绿: 裁成 1:1 之后只剩绿
    const input = await sharp({
      create: { width: 400, height: 200, channels: 3, background: '#ff0000' }
    })
      .composite([
        {
          input: {
            create: {
              width: 200,
              height: 200,
              channels: 3,
              background: '#00ff00'
            }
          },
          left: 100,
          top: 0
        }
      ])
      .png()
      .toBuffer()
    const image = await admit(new Uint8Array(input).buffer)
    const res = await encodeVariants(image, {
      card: { fit: 'cover', width: 100, height: 100, quality: 90, maxMB: 1 }
    })
    if (res instanceof ImageRejection) {
      throw new Error(res.message)
    }
    const { channels } = await sharp(res.card).stats()
    expect(channels[0].mean).toBeLessThan(10)
    expect(channels[1].mean).toBeGreaterThan(245)
  })

  it('每个变体按自己的 quality 与固定的 effort 2 编码', async () => {
    const image = await admit(await createPng(64, 64))
    const avif = vi.spyOn(sharp.prototype, 'avif')
    try {
      const res = await encodeVariants(image, {
        first: { width: 64, height: 64, quality: 60, maxMB: 1 },
        second: { width: 32, height: 32, quality: 32, maxMB: 1 }
      })
      expect(res).not.toBeInstanceOf(ImageRejection)
      expect(avif.mock.calls).toEqual([
        [{ quality: 60, effort: 2 }],
        [{ quality: 32, effort: 2 }]
      ])
    } finally {
      avif.mockRestore()
    }
  })

  it('任何一个变体超过体积上限都拒绝并计费', async () => {
    const image = await admit(await createPng(400, 300))
    const res = await encodeVariants(image, {
      first: { width: 400, height: 300, quality: 50, maxMB: 1 },
      second: { width: 400, height: 300, quality: 50, maxMB: 0.0001 }
    })
    expect(res).toEqual(new ImageRejection('图片体积过大', true))
  })

  it('像素数据解不开时拒绝并计费, 不抛错', async () => {
    const image = await admit(await createTruncatedPng())
    expect(
      await encodeVariants(image, {
        only: { width: 64, height: 64, quality: 50, maxMB: 1 }
      })
    ).toEqual(new ImageRejection('图片已损坏或无法处理', true))
    expect(kunLog).toHaveBeenCalledExactlyOnceWith(
      'image.encode_failed',
      {},
      expect.any(Error)
    )
  })

  it('编码排队已满时拒绝, 不计费', async () => {
    const image = await admit(await createPng(64, 64))
    const release = await saturateEncodeQueue()
    try {
      expect(
        await encodeVariants(image, {
          only: { width: 64, height: 64, quality: 50, maxMB: 1 }
        })
      ).toEqual(new ImageRejection('服务器繁忙, 请稍后重试', false))
    } finally {
      await release()
    }
  })

  it('类型上只收经过准入的图片 (由 pnpm typecheck 执法)', () => {
    const forged = { input: new ArrayBuffer(8), width: 1, height: 1 }
    const plan = { only: { width: 1, height: 1, quality: 1, maxMB: 1 } }
    // @ts-expect-error 没经过 admitImage 的对象不是 AdmittedImage
    const call = () => encodeVariants(forged, plan)
    expect(call).toBeTypeOf('function')
  })
})
