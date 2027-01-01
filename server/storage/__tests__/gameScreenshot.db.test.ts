import { randomUUID } from 'crypto'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import { all } from '@prisma/orm-postgres/orm-client'
import {
  closeDbContract,
  dbContractUrl,
  openDbContract
} from '~/server/db/__tests__/dbContract'
import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

// 游戏截图的增删在真实 PostgreSQL 上的行为 (运行方式见 server/db/__tests__/dbContract.ts): 张数上限由
// game 行锁下的读裁决、没提交的对象经出箱回收而在用的对象删不掉、删游戏时对象随级联入队。一张截图是
// 大图与小图两个对象, 行的 url 指大图, 出箱里两个 key 都要认得回这一行。这几件事
// mock 都测不出来。库外副作用 (S3、Redis、搜索引擎) 换成假实现, 出箱照常写库

const redis = await vi.hoisted(async () =>
  (await import('~/server/auth/__tests__/_redisFake')).createRedisFake()
)
const s3 = vi.hoisted(() => ({
  uploadImageToS3: vi.fn(),
  deleteFileFromS3: vi.fn(),
  deleteFilesFromS3: vi.fn()
}))
// 出箱的单消费者锁在 Redis 上。关着时入口里的 kick 什么都不做, 出箱行留着给用例看; 用例要消费时
// 打开它再自己调 drain
const lease = vi.hoisted(() => ({ open: false }))

vi.mock('~/lib/redis', () => redis.module)
vi.mock('~/lib/meilisearch', () => ({ getMeiliClient: () => null }))
vi.mock('~/lib/s3', () => s3)
vi.mock('~/server/cdn/purgeCloudflareCache', () => ({
  CF_PURGE_MAX_FILES: 100,
  purgeCloudflareCache: vi.fn(async () => ({ status: 200 }))
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))
vi.mock('~/server/jobs/lease', () => ({
  withJobLease: async (
    _spec: unknown,
    fn: (lease: {
      signal: AbortSignal
      progress: () => void
    }) => Promise<unknown>
  ) =>
    lease.open
      ? {
          ran: true,
          value: await fn({
            signal: new AbortController().signal,
            progress: () => {}
          })
        }
      : { ran: false }
}))

const BED = 'https://img.example.test'
const image = {
  screenshot: Buffer.from('avif'),
  miniScreenshot: Buffer.from('avif mini')
}

describe.skipIf(!dbContractUrl)('game screenshots on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let screenshots: typeof import('~/server/storage/gameScreenshot')
  let outbox: typeof import('~/server/storage/s3Outbox')
  let references: typeof import('~/server/storage/references')
  let userId: number
  let gameId: number

  // 一张截图的两个对象 (大图、小图), 按出箱比较时的字典序
  const keysOf = (url: string) => {
    const full = url.slice(BED.length + 1)
    return [full, full.replace(/\.avif$/, '-mini.avif')].sort()
  }
  const urlsInDb = async () =>
    (
      await prisma.orm.public.game_screenshot
        .where({ game_id: gameId })
        .select('url')
        .orderBy((row) => row.id.asc())
        .all()
    ).map((row) => row.url)
  const enqueuedKeys = async () =>
    (await prisma.orm.public.s3_deletion_outbox.select('s3_key').all())
      .map((row) => row.s3_key)
      .sort()
  const deletedKeys = () =>
    [
      ...s3.deleteFileFromS3.mock.calls.map(([key]) => key as string),
      ...s3.deleteFilesFromS3.mock.calls.flatMap(([keys]) => keys as string[])
    ].sort()
  const drain = async () => {
    lease.open = true
    await outbox.drainS3DeletionOutbox()
    lease.open = false
  }
  const added = (
    res: Awaited<ReturnType<typeof screenshots.addGameScreenshot>>
  ) => {
    if (typeof res === 'string') {
      throw new Error(res)
    }
    return res.screenshots
  }

  beforeAll(async () => {
    vi.stubEnv('KUN_VISUAL_NOVEL_IMAGE_BED_URL', BED)
    prisma = await openDbContract()
    screenshots = await import('~/server/storage/gameScreenshot')
    outbox = await import('~/server/storage/s3Outbox')
    references = await import('~/server/storage/references')
  })

  beforeEach(async () => {
    lease.open = false
    s3.uploadImageToS3.mockReset().mockResolvedValue(undefined)
    s3.deleteFileFromS3.mockReset().mockResolvedValue(undefined)
    s3.deleteFilesFromS3
      .mockReset()
      .mockImplementation(async (keys: string[]) => ({
        deleted: new Set(keys),
        errorCodes: []
      }))
    const user = await prisma.orm.public.user.select('id').create({
      name: randomUUID().slice(0, 17),
      email: `${randomUUID()}@example.com`,
      password: 'x',
      role: 4
    })
    userId = user.id
    const game = await prisma.orm.public.game.select('id').create({
      unique_id: randomUUID().slice(0, 8),
      name: 'screenshot contract',
      user_id: userId
    })
    gameId = game.id
  })

  afterEach(async () => {
    // game 与截图行随用户级联
    await prisma.orm.public.user.where({ id: userId }).deleteAndCount()
    await prisma.orm.public.search_outbox
      .where({ game_id: gameId })
      .deleteAndCount()
    await prisma.orm.public.s3_deletion_outbox.where(all()).deleteAndCount()
    redis.reset()
  })

  afterAll(async () => {
    vi.unstubAllEnvs()
    await closeDbContract()
  })

  it('加一张建一行, 按上传的先后返回; 在用的对象出箱删不掉, 删行之后才删', async () => {
    const [first] = added(await screenshots.addGameScreenshot(gameId, image))
    const list = added(await screenshots.addGameScreenshot(gameId, image))

    expect(list.map((item) => item.url)).toEqual(await urlsInDb())
    expect(list[0]).toEqual(first)
    const firstKeys = keysOf(first.url)
    expect(
      s3.uploadImageToS3.mock.calls
        .slice(0, 2)
        .map(([key]) => key as string)
        .sort()
    ).toEqual(firstKeys)
    for (const key of firstKeys) {
      expect(await references.isS3ObjectReferenced(prisma, key)).toBe(true)
    }

    // commit 结果不确定时回收的就是这样一组其实在用的 key: 出箱只删行, 不删对象
    await outbox.enqueueS3Deletion(prisma, firstKeys)
    await drain()
    expect(deletedKeys()).toEqual([])
    expect(await enqueuedKeys()).toEqual([])

    const rest = await screenshots.removeGameScreenshot(gameId, first.id)
    expect(rest).toEqual({ screenshots: [list[1]] })
    expect(await urlsInDb()).toEqual([list[1].url])
    expect(await enqueuedKeys()).toEqual(firstKeys)
    for (const key of firstKeys) {
      expect(await references.isS3ObjectReferenced(prisma, key)).toBe(false)
    }
    await drain()
    expect(deletedKeys()).toEqual(firstKeys)
  })

  it('只差一张放满时并发加两张: 恰好一张成功, 落败的对象入队回收', async () => {
    await prisma.orm.public.game_screenshot.createAndCount(
      Array.from({ length: GAME_SCREENSHOT_LIMIT - 1 }, (_, index) => ({
        game_id: gameId,
        url: `${BED}/uploads/legacy-${index}.avif`
      }))
    )

    const results = await Promise.all([
      screenshots.addGameScreenshot(gameId, image),
      screenshots.addGameScreenshot(gameId, image)
    ])

    expect(results.filter((res) => typeof res === 'string')).toEqual([
      `一个游戏最多 ${GAME_SCREENSHOT_LIMIT} 张截图`
    ])
    const urls = await urlsInDb()
    expect(urls).toHaveLength(GAME_SCREENSHOT_LIMIT)
    const uploaded = s3.uploadImageToS3.mock.calls.map(([key]) => key as string)
    const winner = keysOf(urls.at(-1)!)
    expect(uploaded).toHaveLength(4)
    expect(uploaded).toEqual(expect.arrayContaining(winner))
    expect(await enqueuedKeys()).toEqual(
      uploaded.filter((key) => !winner.includes(key)).sort()
    )
  })

  it('从简介搬来的存量截图只删行, 不入队', async () => {
    const legacy = await prisma.orm.public.game_screenshot.create({
      game_id: gameId,
      url: `${BED}/uploads/20250425165854085.avif`
    })

    expect(await screenshots.removeGameScreenshot(gameId, legacy.id)).toEqual({
      screenshots: []
    })
    expect(await enqueuedKeys()).toEqual([])
  })

  it('别的游戏的截图删不到', async () => {
    const other = await prisma.orm.public.game.select('id').create({
      unique_id: randomUUID().slice(0, 8),
      name: 'screenshot contract other',
      user_id: userId
    })
    const [mine] = added(await screenshots.addGameScreenshot(gameId, image))

    expect(await screenshots.removeGameScreenshot(other.id, mine.id)).toBe(
      '这张截图不存在, 可能已经被删除'
    )
    expect(await urlsInDb()).toEqual([mine.url])
  })

  it('游戏不存在时不上传', async () => {
    expect(await screenshots.addGameScreenshot(2 ** 31 - 1, image)).toBe(
      '这个 Galgame 不存在'
    )
    expect(s3.uploadImageToS3).not.toHaveBeenCalled()
  })

  // 两条路径都先拿 game 行锁 (删截图取 NO KEY UPDATE, 删游戏取 FOR UPDATE), 再碰截图行与出箱行。
  // 这条用例守的是「两边都结束、对象不漏不重」; 它不是互等的复现: 去掉删截图的 game 行锁,
  // 这样并发跑也撞不出那个只有两条语句宽的窗口
  it('删截图与删游戏同时发生: 两边都结束, 不互等, 对象恰好入队一次', async () => {
    const { deleteGameById } = await import('~/server/game/delete')
    const actor = kunTestActor({ uid: userId, role: 4, name: 'root' })

    for (let round = 0; round < 8; round++) {
      const game = await prisma.orm.public.game.select('id').create({
        unique_id: randomUUID().slice(0, 8),
        name: `screenshot race ${round}`,
        user_id: userId
      })
      const [shot] = added(await screenshots.addGameScreenshot(game.id, image))

      const [removed, deleted] = await Promise.all([
        screenshots.removeGameScreenshot(game.id, shot.id),
        deleteGameById({ gameId: game.id }, actor)
      ])

      expect(deleted).toEqual({})
      // 删截图先到就是成功, 后到时游戏 (连同截图) 已经不在
      if (typeof removed === 'string') {
        expect([
          '这个 Galgame 不存在',
          '这张截图不存在, 可能已经被删除'
        ]).toContain(removed)
      } else {
        expect(removed).toEqual({ screenshots: [] })
      }
      expect(await enqueuedKeys()).toEqual(keysOf(shot.url))
      await prisma.orm.public.s3_deletion_outbox.where(all()).deleteAndCount()
      await prisma.orm.public.search_outbox
        .where({ game_id: game.id })
        .deleteAndCount()
    }
  })

  it('删游戏: 截图行随级联消失, 本站上传的对象入队', async () => {
    const { deleteGameById } = await import('~/server/game/delete')
    const [uploaded] = added(await screenshots.addGameScreenshot(gameId, image))
    await prisma.orm.public.game_screenshot.create({
      game_id: gameId,
      url: `${BED}/uploads/legacy.avif`
    })

    expect(
      await deleteGameById(
        { gameId },
        kunTestActor({ uid: userId, role: 4, name: 'root' })
      )
    ).toEqual({})

    expect(await urlsInDb()).toEqual([])
    expect(await enqueuedKeys()).toEqual(keysOf(uploaded.url))
  })
})
