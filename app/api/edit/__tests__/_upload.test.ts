import { describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { encodeGameBanner } from '../_upload'
import {
  createSvg,
  createTruncatedPng,
  saturateEncodeQueue
} from '~/server/image/__tests__/_fixtures'

const createPng = async (
  width: number,
  height: number
): Promise<ArrayBuffer> => {
  const buf = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 100, g: 150, b: 200 }
    }
  })
    .png()
    .toBuffer()
  return buf.buffer.slice(
    buf.byteOffset,
    buf.byteOffset + buf.byteLength
  ) as ArrayBuffer
}

// 写入 (版本目录与 S3 PUT) 见 server/storage/__tests__/gameBanner.test.ts
describe('encodeGameBanner', () => {
  it('原图像素数超过上限时前置拒绝, 不触发编码', async () => {
    const bomb = await createPng(8000, 7000) // 56M > 50M 上限
    expect(await encodeGameBanner(bomb)).toBe('图片尺寸过大')
  }, 30000)

  it('空文件返回错误', async () => {
    expect(await encodeGameBanner(new ArrayBuffer(0))).toBe('上传文件不能为空')
  })

  // 封面不计额度, 这两种失败原先一个照常渲染、一个抛成 500
  it('不收的格式在原图上也拒绝', async () => {
    expect(await encodeGameBanner(await createPng(400, 300), createSvg())).toBe(
      '不支持该图片格式, 仅支持 jpg、png、webp、avif、gif'
    )
  })

  it('像素数据损坏时返回文案, 不抛错', async () => {
    expect(await encodeGameBanner(await createTruncatedPng())).toBe(
      '图片已损坏或无法处理'
    )
  })

  it('编码排队已满时返回限流提示', async () => {
    const image = await createPng(400, 300)
    const release = await saturateEncodeQueue()
    try {
      expect(await encodeGameBanner(image, image)).toBe(
        '服务器繁忙, 请稍后重试'
      )
    } finally {
      await release()
    }
  })

  it('主图缩到 1280×720 以内, 不够大的不放大', async () => {
    const large = await encodeGameBanner(await createPng(1920, 1080))
    const small = await encodeGameBanner(await createPng(1000, 500))
    if (typeof large === 'string' || typeof small === 'string') {
      throw new Error('编码失败')
    }
    const largeMeta = await sharp(large.banner).metadata()
    const smallMeta = await sharp(small.banner).metadata()
    expect([largeMeta.width, largeMeta.height]).toEqual([1280, 720])
    expect([smallMeta.width, smallMeta.height]).toEqual([1000, 500])
  }, 30000)

  it('正常图片编出全部变体, full 变体被限制在 3840 宽以内', async () => {
    const image = await createPng(3900, 100)
    const res = await encodeGameBanner(image, image)
    if (typeof res === 'string') {
      throw new Error(res)
    }
    expect(res.banner.length).toBeGreaterThan(0)
    expect(res.miniBanner.length).toBeGreaterThan(0)
    expect(res.cardBanner.length).toBeGreaterThan(0)
    const fullMeta = await sharp(res.fullBanner).metadata()
    expect(fullMeta.width).toBeLessThanOrEqual(3840)
  }, 30000)

  it('卡片图裁成 640×360; 主图不超过小图的框时直接用主图的内容', async () => {
    const large = await encodeGameBanner(await createPng(1000, 1400))
    const small = await encodeGameBanner(await createPng(460, 215))
    if (typeof large === 'string' || typeof small === 'string') {
      throw new Error('编码失败')
    }
    const card = await sharp(large.cardBanner).metadata()
    expect([card.width, card.height]).toEqual([640, 360])
    expect(small.cardBanner).toBe(small.banner)
  }, 30000)

  it('不带原图时没有 full 变体', async () => {
    const res = await encodeGameBanner(await createPng(400, 300))
    expect(typeof res === 'object' && res.fullBanner).toBeUndefined()
  }, 30000)
})
