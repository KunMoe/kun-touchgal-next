import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import sharp from 'sharp'

const mocks = vi.hoisted(() => ({
  headObject: vi.fn(),
  getFileFromS3: vi.fn(),
  games: vi.fn(),
  replaceGameBanner: vi.fn()
}))

vi.mock('~/lib/s3', () => ({
  headObject: mocks.headObject,
  getFileFromS3: mocks.getFileFromS3
}))
vi.mock('~/lib/redis', () => ({ redis: {} }))
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { all: mocks.games }
  })
)
vi.mock('~/server/search/sync', () => ({
  drainSearchOutboxUntilEmpty: vi.fn()
}))
vi.mock('~/server/storage/s3Outbox', () => ({ enqueueS3Deletion: vi.fn() }))
vi.mock('~/server/storage/gameBanner', () => ({
  replaceGameBanner: mocks.replaceGameBanner
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { shrinkGameBanners } from '~/migration/shrinkGameBanner'

const BED = 'https://img.example.test'
const UUID = '0f8c8a8e-3a3b-4c5d-9e6f-1a2b3c4d5e6f'
const LEGACY = { id: 1, banner: `${BED}/patch/1/banner/banner.avif` }
const VERSIONED = { id: 2, banner: `${BED}/patch/2/banner/${UUID}/banner.avif` }

const s3Error = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), {
    $metadata: { httpStatusCode: status }
  })

// 带细节的图: 纯色图缩小前后体积差不多, 会落进「省不到两成」
const avif = (width: number, height: number) =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: '#336699',
      noise: { type: 'gaussian', mean: 128, sigma: 30 }
    }
  })
    .avif({ quality: 60, effort: 0 })
    .toBuffer()

// 主图都做得扁一些, 编码快
let wide: Buffer
let bucket: Map<string, Buffer>
let backupDir: string

beforeAll(async () => {
  wide = await avif(1920, 400)
})

beforeEach(async () => {
  vi.resetAllMocks()
  vi.stubEnv('KUN_VISUAL_NOVEL_IMAGE_BED_URL', BED)
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  bucket = new Map()
  const read = async (key: string) => {
    const object = bucket.get(key)
    if (!object) {
      throw s3Error(404)
    }
    return object
  }
  mocks.headObject.mockImplementation(read)
  mocks.getFileFromS3.mockImplementation(read)
  mocks.replaceGameBanner.mockResolvedValue({ banner: 'new' })
  backupDir = await mkdtemp(path.join(tmpdir(), 'shrink-banner-'))
})

afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await rm(backupDir, { recursive: true, force: true })
})

const encodedOf = (call: number) =>
  mocks.replaceGameBanner.mock.calls[call][1] as Record<
    'banner' | 'miniBanner' | 'cardBanner' | 'fullBanner',
    Buffer
  >

const sizeOf = async (image: Buffer) => {
  const { width, height } = await sharp(image).metadata()
  return [width, height]
}

describe('shrinkGameBanners', () => {
  it('没有大图的老封面: 主图缩到 1280 宽, 旧主图的原始字节留作大图并备份', async () => {
    bucket.set('patch/1/banner/banner.avif', wide)
    mocks.games.mockResolvedValue([LEGACY])

    const { counts, bytes } = await shrinkGameBanners({
      apply: true,
      backupDir
    })

    expect(counts).toMatchObject({ scanned: 1, replaced: 1, failed: 0 })
    expect(mocks.replaceGameBanner).toHaveBeenCalledWith(1, expect.anything(), {
      expectedPointer: LEGACY.banner
    })
    const encoded = encodedOf(0)
    expect(await sizeOf(encoded.banner)).toEqual([1280, 267])
    expect(await sizeOf(encoded.miniBanner)).toEqual([460, 96])
    expect(await sizeOf(encoded.cardBanner)).toEqual([640, 360])
    expect(encoded.fullBanner.equals(wide)).toBe(true)
    expect(bytes).toEqual({
      before: wide.length,
      after: encoded.banner.length
    })

    const backup = await readFile(path.join(backupDir, '1.avif'))
    expect(backup.equals(wide)).toBe(true)
    expect(
      JSON.parse(await readFile(path.join(backupDir, 'manifest.jsonl'), 'utf8'))
    ).toEqual({
      id: 1,
      banner: LEGACY.banner,
      width: 1920,
      height: 400,
      bytes: wide.length,
      hadFull: false
    })
  })

  it('已有的大图原样带到新版本', async () => {
    const full = Buffer.from('full')
    bucket.set(`patch/2/banner/${UUID}/banner.avif`, wide)
    bucket.set(`patch/2/banner/${UUID}/banner-full.avif`, full)
    mocks.games.mockResolvedValue([VERSIONED])

    await shrinkGameBanners({ apply: true, backupDir })

    expect(encodedOf(0).fullBanner).toBe(full)
  })

  // 读不到与读失败要分开: 当成「没有大图」的话, 旧大图会随旧版本被回收
  it('读大图失败 (不是不存在) 时这一部不换', async () => {
    mocks.getFileFromS3.mockImplementation(async (key: string) => {
      if (key.endsWith('banner-full.avif')) {
        throw s3Error(503)
      }
      return wide
    })
    mocks.games.mockResolvedValue([LEGACY])

    const { counts } = await shrinkGameBanners({ apply: true, backupDir })

    expect(counts).toMatchObject({ failed: 1, replaced: 0 })
    expect(mocks.replaceGameBanner).not.toHaveBeenCalled()
  })

  it('默认只预演: 数出会换的, 不换也不写备份', async () => {
    bucket.set('patch/1/banner/banner.avif', wide)
    mocks.games.mockResolvedValue([LEGACY])

    const { counts } = await shrinkGameBanners({ apply: false, backupDir })

    expect(counts).toMatchObject({ shrinkable: 1, replaced: 0 })
    expect(mocks.replaceGameBanner).not.toHaveBeenCalled()
    expect(await readdir(backupDir)).toEqual([])
  })

  it('不超过 1280 宽、省不到两成、主图不在桶里、指针认不出的都不换', async () => {
    bucket.set('patch/1/banner/banner.avif', await avif(1280, 400))
    bucket.set(
      `patch/2/banner/${UUID}/banner.avif`,
      await sharp({
        create: { width: 1300, height: 700, channels: 3, background: '#369' }
      })
        .avif()
        .toBuffer()
    )
    mocks.games.mockResolvedValue([
      LEGACY,
      VERSIONED,
      { id: 3, banner: `${BED}/patch/3/banner/banner.avif` },
      { id: 4, banner: 'https://old.example.test/patch/4/banner/banner.avif' }
    ])

    const { counts } = await shrinkGameBanners({ apply: true, backupDir })

    expect(counts).toMatchObject({
      narrow: 1,
      notSmaller: 1,
      sourceMissing: 1,
      unrecognized: 1,
      failed: 0
    })
    expect(mocks.replaceGameBanner).not.toHaveBeenCalled()
  })

  it('编码期间封面被换过: 记为 superseded, 不算失败', async () => {
    bucket.set('patch/1/banner/banner.avif', wide)
    mocks.games.mockResolvedValue([LEGACY])
    mocks.replaceGameBanner.mockResolvedValue('封面在处理期间被换过')

    const { counts, bytes } = await shrinkGameBanners({
      apply: true,
      backupDir
    })

    expect(counts).toMatchObject({ superseded: 1, replaced: 0, failed: 0 })
    expect(bytes).toEqual({ before: 0, after: 0 })
  })

  it('只看浏览量最高的 top 部, 换满 limit 部就停', async () => {
    mocks.getFileFromS3.mockImplementation(async (key: string) => {
      if (key.endsWith('banner-full.avif')) {
        throw s3Error(404)
      }
      return wide
    })
    mocks.games.mockResolvedValue([LEGACY, VERSIONED])

    const { counts } = await shrinkGameBanners({
      apply: true,
      backupDir,
      top: 2,
      limit: 1
    })

    expect(counts).toMatchObject({ scanned: 1, replaced: 1 })
    expect(mocks.games.mock.calls[0][0]).toMatchObject({
      orderBy: [{ view: 'desc' }, { id: 'desc' }],
      limit: 2
    })
  })

  it('连续失败到上限就停', async () => {
    mocks.games.mockResolvedValue(
      Array.from({ length: 20 }, (_, i) => ({
        id: i + 1,
        banner: `${BED}/patch/${i + 1}/banner/banner.avif`
      }))
    )
    mocks.getFileFromS3.mockRejectedValue(s3Error(500))

    await expect(shrinkGameBanners({ apply: true, backupDir })).rejects.toThrow(
      /连续 5 部失败/
    )
    expect(mocks.getFileFromS3).toHaveBeenCalledTimes(5)
  })
})
