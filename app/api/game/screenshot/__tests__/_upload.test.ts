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

const sizeOf = async (encoded: Buffer | string) => {
  if (typeof encoded === 'string') {
    throw new Error(encoded)
  }
  const { format, compression, width, height } = await sharp(encoded).metadata()
  return { format, compression, width, height }
}

// 准入的各种拒绝在 server/image/__tests__/pipeline.test.ts; 这里只核对截图自己的规格
describe('encodeGameScreenshot', () => {
  it('编成 AVIF, 等比缩进 1920×1080', async () => {
    expect(
      await sizeOf(await encodeGameScreenshot(await createPng(3840, 2160)))
    ).toEqual({ format: 'heif', compression: 'av1', width: 1920, height: 1080 })
  }, 30000)

  it('竖图按高缩, 不裁切', async () => {
    expect(
      await sizeOf(await encodeGameScreenshot(await createPng(1200, 2400)))
    ).toMatchObject({ width: 540, height: 1080 })
  }, 30000)

  it('装得进框的图不放大', async () => {
    expect(
      await sizeOf(await encodeGameScreenshot(await createPng(800, 600)))
    ).toMatchObject({ width: 800, height: 600 })
  }, 30000)

  it('准入不过时返回文案, 不编码', async () => {
    expect(await encodeGameScreenshot(new ArrayBuffer(0))).toBe(
      '上传文件不能为空'
    )
    expect(
      await encodeGameScreenshot(toArrayBuffer(Buffer.from('not an image')))
    ).toBe('无法识别的图片文件')
  })
})
