import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { encodeGameScreenshot } from '../_upload'

const toArrayBuffer = (buf: Buffer) =>
  buf.buffer.slice(
    buf.byteOffset,
    buf.byteOffset + buf.byteLength
  ) as ArrayBuffer

const createPng = async (width: number, height: number) =>
  toArrayBuffer(
    await sharp({
      create: {
        width,
        height,
        channels: 3,
        background: { r: 100, g: 150, b: 200 }
      }
    })
      .png()
      .toBuffer()
  )

type Encoded = Awaited<ReturnType<typeof encodeGameScreenshot>>

const metaOf = async (image: Buffer) => {
  const { format, compression, width, height } = await sharp(image).metadata()
  return { format, compression, width, height }
}

// 大图与小图各自的格式与尺寸
const sizesOf = async (encoded: Encoded) => {
  if (typeof encoded === 'string') {
    throw new Error(encoded)
  }
  return {
    screenshot: await metaOf(encoded.screenshot),
    miniScreenshot: await metaOf(encoded.miniScreenshot)
  }
}

const AVIF = { format: 'heif', compression: 'av1' }

// 准入的各种拒绝在 server/image/__tests__/pipeline.test.ts; 这里只核对截图自己的规格
describe('encodeGameScreenshot', () => {
  it('一张图编成两份 AVIF: 大图长边不超过 3840, 小图等比缩进 960×540', async () => {
    expect(
      await sizesOf(await encodeGameScreenshot(await createPng(5120, 2880)))
    ).toEqual({
      screenshot: { ...AVIF, width: 3840, height: 2160 },
      miniScreenshot: { ...AVIF, width: 960, height: 540 }
    })
  })

  it('3840 以内的图大图不缩', async () => {
    expect(
      await sizesOf(await encodeGameScreenshot(await createPng(1920, 1080)))
    ).toMatchObject({
      screenshot: { width: 1920, height: 1080 },
      miniScreenshot: { width: 960, height: 540 }
    })
  })

  it('竖图按高缩, 不裁切', async () => {
    expect(
      await sizesOf(await encodeGameScreenshot(await createPng(2400, 4800)))
    ).toMatchObject({
      screenshot: { width: 1920, height: 3840 },
      miniScreenshot: { width: 270, height: 540 }
    })
  })

  it('装得进小图框的图两份都不放大', async () => {
    expect(
      await sizesOf(await encodeGameScreenshot(await createPng(640, 480)))
    ).toMatchObject({
      screenshot: { width: 640, height: 480 },
      miniScreenshot: { width: 640, height: 480 }
    })
  })

  it('准入不过时返回文案, 不编码', async () => {
    expect(await encodeGameScreenshot(new ArrayBuffer(0))).toBe(
      '上传文件不能为空'
    )
    expect(
      await encodeGameScreenshot(toArrayBuffer(Buffer.from('not an image')))
    ).toBe('无法识别的图片文件')
  })
})
