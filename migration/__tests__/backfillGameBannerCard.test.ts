import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'

const mocks = vi.hoisted(() => ({
  headObject: vi.fn(),
  getFileFromS3: vi.fn(),
  uploadImageToS3: vi.fn(),
  games: vi.fn(),
  currentGame: vi.fn(),
  enqueueS3Deletion: vi.fn()
}))

vi.mock('~/lib/s3', () => ({
  headObject: mocks.headObject,
  getFileFromS3: mocks.getFileFromS3,
  uploadImageToS3: mocks.uploadImageToS3
}))
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { all: mocks.games, first: mocks.currentGame }
  })
)
vi.mock('~/server/storage/s3Outbox', () => ({
  enqueueS3Deletion: mocks.enqueueS3Deletion
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { prisma } from '~/prisma/index'
import { backfillGameBannerCards } from '~/migration/backfillGameBannerCard'

const BED = 'https://img.example.test'
const UUID = '0f8c8a8e-3a3b-4c5d-9e6f-1a2b3c4d5e6f'
const LEGACY = { id: 1, banner: `${BED}/patch/1/banner/banner.avif` }
const VERSIONED = { id: 2, banner: `${BED}/patch/2/banner/${UUID}/banner.avif` }

const s3Error = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), {
    $metadata: { httpStatusCode: status }
  })

const avif = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#336699' } })
    .avif()
    .toBuffer()

// 桶里的对象; 不在里面的 key 按 missingStatus 回错
let bucket: Map<string, Buffer>
let missingStatus: number

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('KUN_VISUAL_NOVEL_IMAGE_BED_URL', BED)
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  bucket = new Map()
  missingStatus = 404
  const read = async (key: string) => {
    const object = bucket.get(key)
    if (!object) {
      throw s3Error(missingStatus)
    }
    return object
  }
  mocks.headObject.mockImplementation(read)
  mocks.getFileFromS3.mockImplementation(read)
  mocks.uploadImageToS3.mockImplementation(async (key: string, body: Buffer) =>
    bucket.set(key, body)
  )
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

// 每次运行从头翻页: 第一页是全部作品, 第二页为空
const withGames = (...games: { id: number; banner: string }[]) => {
  mocks.games.mockReset().mockResolvedValueOnce(games).mockResolvedValue([])
  mocks.currentGame.mockImplementation(
    async ({ where }: { where: { id: number } }) =>
      games.find((game) => game.id === where.id) ?? null
  )
}

describe('backfillGameBannerCards', () => {
  it('默认只预演: 数出缺的, 不读主图、不写', async () => {
    withGames(LEGACY, VERSIONED)
    bucket.set('patch/1/banner/banner-card.avif', Buffer.from('card'))

    const counts = await backfillGameBannerCards({ apply: false })

    expect(counts).toMatchObject({ scanned: 2, exists: 1, missing: 1 })
    expect(mocks.getFileFromS3).not.toHaveBeenCalled()
    expect(mocks.uploadImageToS3).not.toHaveBeenCalled()
  })

  it('从主图编出 640×360 写到同一个版本目录, 再跑一次补 0 部', async () => {
    withGames(LEGACY, VERSIONED)
    bucket.set('patch/1/banner/banner.avif', await avif(1280, 720))
    bucket.set(`patch/2/banner/${UUID}/banner.avif`, await avif(700, 1000))

    expect(await backfillGameBannerCards({ apply: true })).toMatchObject({
      written: 2,
      failed: 0
    })
    for (const key of [
      'patch/1/banner/banner-card.avif',
      `patch/2/banner/${UUID}/banner-card.avif`
    ]) {
      const { width, height } = await sharp(bucket.get(key)).metadata()
      expect([width, height]).toEqual([640, 360])
    }
    expect(mocks.enqueueS3Deletion).not.toHaveBeenCalled()

    withGames(LEGACY, VERSIONED)
    mocks.uploadImageToS3.mockClear()
    expect(await backfillGameBannerCards({ apply: true })).toMatchObject({
      exists: 2,
      written: 0
    })
    expect(mocks.uploadImageToS3).not.toHaveBeenCalled()
  })

  it('主图不超过小图的框时原样复制', async () => {
    withGames(LEGACY)
    const main = await avif(460, 215)
    bucket.set('patch/1/banner/banner.avif', main)

    await backfillGameBannerCards({ apply: true })

    expect(bucket.get('patch/1/banner/banner-card.avif')).toEqual(main)
  })

  it('指针认不出、主图不在桶里: 只计数, 不算失败', async () => {
    withGames(LEGACY, {
      id: 3,
      banner: 'https://old.example.test/patch/3/banner/banner.avif'
    })

    expect(await backfillGameBannerCards({ apply: true })).toMatchObject({
      unrecognized: 1,
      sourceMissing: 1,
      failed: 0
    })
    expect(mocks.uploadImageToS3).not.toHaveBeenCalled()
  })

  // 那边的回收可能在写入之前就跑过了, 不补一次入队就是没人回收的对象
  it.each([
    ['封面被换掉', { banner: VERSIONED.banner.replace('0f8c', '1f8c') }],
    ['游戏被删', null]
  ])('编码期间%s: 刚写的卡片图入删除写出箱', async (_label, current) => {
    withGames(VERSIONED)
    mocks.currentGame.mockReset().mockResolvedValue(current)
    bucket.set(`patch/2/banner/${UUID}/banner.avif`, await avif(1280, 720))

    expect(await backfillGameBannerCards({ apply: true })).toMatchObject({
      superseded: 1,
      written: 0
    })
    expect(mocks.enqueueS3Deletion.mock.calls).toEqual([
      [prisma, [`patch/2/banner/${UUID}/banner-card.avif`]]
    ])
  })

  it('存储对不存在的对象回 403 时同样认得出缺哪些', async () => {
    missingStatus = 403
    withGames(LEGACY)

    expect(await backfillGameBannerCards({ apply: false })).toMatchObject({
      missing: 1
    })
  })

  it('一部失败不影响其余', async () => {
    withGames(LEGACY, VERSIONED)
    bucket.set('patch/1/banner/banner.avif', Buffer.from('not an image'))
    bucket.set(`patch/2/banner/${UUID}/banner.avif`, await avif(1280, 720))

    expect(await backfillGameBannerCards({ apply: true })).toMatchObject({
      written: 1,
      failed: 1
    })
  })

  it('连续失败到上限就停, 不把整个库跑一遍', async () => {
    const games = Array.from({ length: 100 }, (_, i) => ({
      id: i + 1,
      banner: `${BED}/patch/${i + 1}/banner/banner.avif`
    }))
    withGames(...games)
    mocks.headObject
      .mockReset()
      .mockRejectedValueOnce(s3Error(404))
      .mockRejectedValue(s3Error(500))

    await expect(backfillGameBannerCards({ apply: false })).rejects.toThrow(
      /连续 \d+ 部失败/
    )
    expect(mocks.headObject.mock.calls.length).toBeLessThan(30)
  })

  it('--limit 到了就停', async () => {
    const games = Array.from({ length: 50 }, (_, i) => ({
      id: i + 1,
      banner: `${BED}/patch/${i + 1}/banner/banner.avif`
    }))
    withGames(...games)

    const counts = await backfillGameBannerCards({
      apply: false,
      limit: 3,
      concurrency: 1
    })

    expect(counts).toMatchObject({ scanned: 3, missing: 3 })
    expect(mocks.games).toHaveBeenCalledTimes(1)
  })
})
