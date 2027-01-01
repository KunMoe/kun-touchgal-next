import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 游戏截图的增删: 大图与小图两个对象在事务外写好 → game 行锁下数张数、建行; 删行时两个对象随行入删除写出箱。
// 语句顺序与提交 / 回滚由录制型 prisma 假对象记下; 出箱删之前的引用判定在 references.test.ts

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)

const mocks = vi.hoisted(() => ({
  uploadImageToS3: vi.fn(),
  enqueueS3Deletion: vi.fn(),
  kickS3DeletionDrain: vi.fn(),
  recordKunChanges: vi.fn()
}))

vi.mock('~/prisma/index', () => rec.module)
vi.mock('~/lib/s3', () => ({ uploadImageToS3: mocks.uploadImageToS3 }))
vi.mock('~/server/storage/s3Outbox', () => ({
  enqueueS3Deletion: mocks.enqueueS3Deletion,
  kickS3DeletionDrain: mocks.kickS3DeletionDrain
}))
vi.mock('~/server/cache/publish', () => ({
  recordKunChanges: mocks.recordKunChanges
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { kunLog } from '~/lib/log.server'
import { kunSql } from '~/prisma/builder'
import { lockingRead } from '~/server/db/__tests__/recordingTransaction'
import type { KunTx } from '~/prisma/index'
import {
  addGameScreenshot,
  enqueueGameScreenshotDeletions,
  removeGameScreenshot
} from '~/server/storage/gameScreenshot'

const BED = 'https://img.example.test'
const GAME_ID = 42
const LOCK = 'game.all FOR NO KEY UPDATE'
const OBJECT_URL = new RegExp(
  `^${BED}/patch/${GAME_ID}/screenshot/[0-9a-f-]{36}/game-image\\.avif$`
)
const encoded = {
  screenshot: Buffer.from('avif'),
  miniScreenshot: Buffer.from('avif mini')
}

// 一张截图的两个对象, url 指大图
const uploadedAt = (uuid: string) => {
  const dir = `patch/${GAME_ID}/screenshot/${uuid}`
  return {
    keys: [`${dir}/game-image.avif`, `${dir}/game-image-mini.avif`],
    url: `${BED}/${dir}/game-image.avif`
  }
}
const first = uploadedAt('0f8c8a8e-3a3b-4c5d-9e6f-1a2b3c4d5e6f')
const second = uploadedAt('1a2b3c4d-5e6f-4a8b-9c0d-0f8c8a8e3a3b')
// 只存一个对象的时期留下的: 没有小图
const singleKey = `patch/${GAME_ID}/screenshot/2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e.avif`
const singleUrl = `${BED}/${singleKey}`
// 从简介搬来的存量: 更早的图床目录, 不是按游戏存的
const legacyUrl = `${BED}/uploads/20250425165854085.avif`

// 入队函数是 mock: 让它在收到的 client 上记一条语句, 用的是事务 tx 的话这条语句落在那次尝试里,
// 用的是事务外的 prisma 就落在 rec.outside 里
const s3Mark = kunSql`-- enqueueS3Deletion`.affectedCount().build()
const markOn = async (client: KunTx) => {
  await client.execute(s3Mark)
}

// 事务外写入的两个 key: 大图在前
const uploadedKeys = () =>
  mocks.uploadImageToS3.mock.calls.map(([key]) => key as string)

beforeEach(() => {
  vi.resetAllMocks()
  rec.reset()
  vi.stubEnv('KUN_VISUAL_NOVEL_IMAGE_BED_URL', BED)
  mocks.enqueueS3Deletion.mockImplementation(markOn)
  rec.on('game.first', { unique_id: 'u42' })
  rec.on('game_screenshot.all', [])
  rec.on(
    'game_screenshot.create',
    ({ data }: { data: { game_id: number; url: string } }) => ({
      id: 7,
      created: new Date(),
      ...data
    })
  )
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('addGameScreenshot', () => {
  it('先把大图与小图写好, 再在 game 行锁下数张数、建行; 返回全部截图并报告详情变更', async () => {
    rec.on('game_screenshot.all', [{ id: 3, url: first.url }])

    const res = await addGameScreenshot(GAME_ID, encoded)

    expect(res).toEqual({
      screenshots: [
        { id: 3, url: first.url },
        { id: 7, url: expect.stringMatching(OBJECT_URL) }
      ]
    })
    const created = (res as { screenshots: { url: string }[] }).screenshots[1]
    // 建行用的地址就是事务外写进去的大图, 小图在同一个目录下
    const full = created.url.slice(BED.length + 1)
    const mini = full.replace(/\.avif$/, '-mini.avif')
    expect(mocks.uploadImageToS3.mock.calls).toEqual([
      [full, encoded.screenshot, 'image/avif'],
      [mini, encoded.miniScreenshot, 'image/avif']
    ])

    const [attempt] = rec.attempts
    expect(attempt.committed).toBe(true)
    expect(rec.labels()).toEqual([
      LOCK,
      'game_screenshot.all',
      'game_screenshot.create'
    ])
    expect(rec.argsOf(LOCK)).toEqual([
      lockingRead(LOCK, { id: { in: [GAME_ID] } })
    ])
    expect(rec.argsOf('game_screenshot.create')).toEqual([
      { data: { game_id: GAME_ID, url: created.url } }
    ])
    expect(mocks.recordKunChanges).toHaveBeenCalledWith(expect.anything(), [
      { kind: 'game', gameId: GAME_ID, uniqueId: 'u42' }
    ])
    expect(mocks.enqueueS3Deletion).not.toHaveBeenCalled()
  })

  it('游戏不存在时不上传', async () => {
    rec.on('game.first', null)

    expect(await addGameScreenshot(GAME_ID, encoded)).toBe(
      '这个 Galgame 不存在'
    )
    expect(mocks.uploadImageToS3).not.toHaveBeenCalled()
    expect(rec.attempts).toHaveLength(0)
  })

  it('行锁下数到已经放满: 回滚, 已上传的两个对象入队回收', async () => {
    rec.on(
      'game_screenshot.all',
      Array.from({ length: GAME_SCREENSHOT_LIMIT }, (_, index) => ({
        id: index + 1,
        url: legacyUrl
      }))
    )

    const res = await addGameScreenshot(GAME_ID, encoded)

    expect(res).toBe(`一个游戏最多 ${GAME_SCREENSHOT_LIMIT} 张截图`)
    expect(rec.attempts[0].rolledBack).toBe(true)
    expect(rec.labels()).not.toContain('game_screenshot.create')
    // 回收经事务外的客户端入队, 再踢一次消费
    expect(mocks.enqueueS3Deletion).toHaveBeenCalledTimes(1)
    expect(uploadedKeys()).toHaveLength(2)
    expect(mocks.enqueueS3Deletion).toHaveBeenCalledWith(
      expect.anything(),
      uploadedKeys()
    )
    expect(rec.outside.map((statement) => statement.label)).toContain(
      'execute: -- enqueueS3Deletion'
    )
    expect(mocks.kickS3DeletionDrain).toHaveBeenCalledTimes(1)
    expect(mocks.recordKunChanges).not.toHaveBeenCalled()
  })

  it('commit 抛错 (结果不确定) 时照样入队回收: 行若其实落库了, 出箱删之前的引用判定会放过它', async () => {
    rec.failNextCommit(new Error('connection lost'))

    await expect(addGameScreenshot(GAME_ID, encoded)).rejects.toThrow(
      'connection lost'
    )
    expect(mocks.enqueueS3Deletion).toHaveBeenCalledWith(
      expect.anything(),
      uploadedKeys()
    )
  })

  it('事务没开起来时也回收已上传的对象', async () => {
    rec.failNextBegin(new Error('pool timeout'))

    await expect(addGameScreenshot(GAME_ID, encoded)).rejects.toThrow(
      'pool timeout'
    )
    expect(mocks.enqueueS3Deletion).toHaveBeenCalledWith(
      expect.anything(),
      uploadedKeys()
    )
  })

  it('上传失败: 不开事务, 就地回收后原样抛出', async () => {
    mocks.uploadImageToS3.mockRejectedValue(new Error('S3 down'))

    await expect(addGameScreenshot(GAME_ID, encoded)).rejects.toThrow('S3 down')
    expect(rec.attempts).toHaveLength(0)
    expect(mocks.enqueueS3Deletion).toHaveBeenCalledWith(
      expect.anything(),
      uploadedKeys()
    )
  })

  it('只有小图没写成: 等大图也写完再回收, 两个对象一起入队', async () => {
    let fullWritten = false
    mocks.uploadImageToS3.mockImplementation(async (key: string) => {
      if (key.endsWith('-mini.avif')) {
        throw new Error('mini failed')
      }
      // 大图晚一拍才写完: 回收不能抢在它前面
      await new Promise((resolve) => setTimeout(resolve, 5))
      fullWritten = true
    })
    mocks.enqueueS3Deletion.mockImplementation(async () => {
      expect(fullWritten).toBe(true)
    })

    await expect(addGameScreenshot(GAME_ID, encoded)).rejects.toThrow(
      'mini failed'
    )
    expect(rec.attempts).toHaveLength(0)
    expect(mocks.enqueueS3Deletion).toHaveBeenCalledWith(
      expect.anything(),
      uploadedKeys()
    )
  })

  it('上传失败之后回收也没入上队: 记一条日志, 抛出的仍是上传的错误', async () => {
    mocks.uploadImageToS3.mockRejectedValue(new Error('S3 down'))
    mocks.enqueueS3Deletion.mockRejectedValue(new Error('db down'))

    await expect(addGameScreenshot(GAME_ID, encoded)).rejects.toThrow('S3 down')
    expect(kunLog).toHaveBeenCalledWith(
      'screenshot.recycle_enqueue_failed',
      { gameId: GAME_ID, keys: uploadedKeys().join(',') },
      expect.any(Error)
    )
  })
})

describe('removeGameScreenshot', () => {
  beforeEach(() => {
    rec.on('game_screenshot.deleteFirst', { id: 3, url: first.url })
    rec.on('game_screenshot.all', [{ id: 5, url: second.url }])
  })

  it('删行与大图、小图入队在同一个事务里, 提交后踢一次消费; 返回剩下的截图', async () => {
    const res = await removeGameScreenshot(GAME_ID, 3)

    expect(res).toEqual({ screenshots: [{ id: 5, url: second.url }] })
    const [attempt] = rec.attempts
    expect(attempt.committed).toBe(true)
    // game 行锁排在截图行与出箱行之前, 与删游戏同向
    expect(rec.labels()).toEqual([
      LOCK,
      'game_screenshot.deleteFirst',
      'execute: -- enqueueS3Deletion',
      'game_screenshot.all'
    ])
    // 带着 game_id: 别的游戏的截图删不到
    expect(rec.argsOf('game_screenshot.deleteFirst')).toEqual([
      { where: { id: 3, game_id: GAME_ID } }
    ])
    // 不留宽限期
    expect(mocks.enqueueS3Deletion).toHaveBeenCalledWith(
      expect.anything(),
      first.keys
    )
    expect(mocks.kickS3DeletionDrain).toHaveBeenCalledTimes(1)
    expect(mocks.recordKunChanges).toHaveBeenCalledWith(expect.anything(), [
      { kind: 'game', gameId: GAME_ID, uniqueId: 'u42' }
    ])
  })

  it('只存一个对象的存量: 入队的只有它自己', async () => {
    rec.on('game_screenshot.deleteFirst', { id: 3, url: singleUrl })

    await removeGameScreenshot(GAME_ID, 3)

    expect(mocks.enqueueS3Deletion).toHaveBeenCalledWith(expect.anything(), [
      singleKey
    ])
  })

  it.each([
    ['更早的图床目录', legacyUrl],
    ['外站地址', 'https://other.example.test/a.png'],
    [
      '别的游戏的截图对象',
      `${BED}/patch/43/screenshot/0f8c8a8e-3a3b-4c5d-9e6f-1a2b3c4d5e6f/game-image.avif`
    ]
  ])('认不出 key 的地址只删行, 不回收对象: %s', async (_, url) => {
    rec.on('game_screenshot.deleteFirst', { id: 3, url })

    const res = await removeGameScreenshot(GAME_ID, 3)

    expect(res).toEqual({ screenshots: [{ id: 5, url: second.url }] })
    expect(rec.attempts[0].committed).toBe(true)
    expect(mocks.enqueueS3Deletion).not.toHaveBeenCalled()
    expect(mocks.kickS3DeletionDrain).not.toHaveBeenCalled()
  })

  it('截图不存在 (已经被删, 或不是这个游戏的) 时回滚, 什么都不入队', async () => {
    rec.on('game_screenshot.deleteFirst', null)

    expect(await removeGameScreenshot(GAME_ID, 3)).toBe(
      '这张截图不存在, 可能已经被删除'
    )
    expect(rec.attempts[0].rolledBack).toBe(true)
    expect(mocks.enqueueS3Deletion).not.toHaveBeenCalled()
    expect(mocks.recordKunChanges).not.toHaveBeenCalled()
  })

  it('游戏不存在时不开事务', async () => {
    rec.on('game.first', null)

    expect(await removeGameScreenshot(GAME_ID, 3)).toBe('这个 Galgame 不存在')
    expect(rec.attempts).toHaveLength(0)
  })
})

describe('enqueueGameScreenshotDeletions', () => {
  it('只把认得出 key 的截图对象入队', async () => {
    rec.on('game_screenshot.all', [
      { id: 1, url: first.url },
      { id: 2, url: legacyUrl },
      { id: 3, url: singleUrl },
      { id: 4, url: second.url }
    ])

    await rec.module.prisma.transaction(async (tx) => {
      await enqueueGameScreenshotDeletions(tx as KunTx, GAME_ID)
    })

    expect(mocks.enqueueS3Deletion).toHaveBeenCalledWith(expect.anything(), [
      ...first.keys,
      singleKey,
      ...second.keys
    ])
    expect(rec.labels()).toEqual([
      'game_screenshot.all',
      'execute: -- enqueueS3Deletion'
    ])
  })
})
