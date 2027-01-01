import { randomUUID } from 'crypto'
import sharp from 'sharp'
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
import { kunCount } from '~/server/db/rows'
import { kunSql } from '~/prisma/builder'

// 建档在真实 PostgreSQL 上的行为 (运行方式见 server/db/__tests__/dbContract.ts): 预取的 id 与
// autoincrement 同一个序列、上传封面期间没有打开的事务、并发填同一个外部 ID 时输的一方回收自己的
// 封面。这几件事 mock 都测不出来。库外副作用 (S3、Redis、搜索引擎) 换成假实现, 两个出箱照常写库

const redis = await vi.hoisted(async () =>
  (await import('~/server/auth/__tests__/_redisFake')).createRedisFake()
)
const s3 = vi.hoisted(() => ({
  uploadImageToS3: vi.fn(),
  deleteFileFromS3: vi.fn(),
  deleteFilesFromS3: vi.fn()
}))

vi.mock('~/lib/redis', () => redis.module)
vi.mock('~/lib/meilisearch', () => ({ getMeiliClient: () => null }))
vi.mock('~/lib/s3', () => s3)
// 出箱的单消费者锁在 Redis 上, 与这里测的无关: 直接执行任务体
vi.mock('~/server/jobs/lease', () => ({
  withJobLease: async (
    _spec: unknown,
    fn: (lease: {
      signal: AbortSignal
      progress: () => void
    }) => Promise<unknown>
  ) => ({
    ran: true,
    value: await fn({
      signal: new AbortController().signal,
      progress: () => {}
    })
  })
}))

const TAKEN = '您填写的外部 ID 已经被其它 Galgame 使用, 请检查后重试'
const BANNER_KEY =
  /^patch\/(\d+)\/banner\/[0-9a-f-]{36}\/banner(-mini|-card)?\.avif$/

describe.skipIf(!dbContractUrl)('galgame create on real PostgreSQL', () => {
  let prisma: Awaited<ReturnType<typeof openDbContract>>
  let createGalgame: typeof import('~/app/api/edit/create').createGalgame
  let banner: ArrayBuffer
  let userId: number

  beforeAll(async () => {
    prisma = await openDbContract()
    ;({ createGalgame } = await import('~/app/api/edit/create'))
    const png = await sharp({
      create: {
        width: 400,
        height: 300,
        channels: 3,
        background: { r: 100, g: 150, b: 200 }
      }
    })
      .png()
      .toBuffer()
    banner = new Uint8Array(png).buffer
  })

  beforeEach(async () => {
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
      password: 'x'
    })
    userId = user.id
  })

  afterEach(async () => {
    const games = await prisma.orm.public.game
      .where({ user_id: userId })
      .select('id')
      .all()
    // game、别名、统计行与萌萌点流水随用户级联
    await prisma.orm.public.user.where({ id: userId }).deleteAndCount()
    await prisma.orm.public.search_outbox
      .where((entry) => entry.game_id.in(games.map(({ id }) => id)))
      .deleteAndCount()
    await prisma.orm.public.s3_deletion_outbox.where(all()).deleteAndCount()
    redis.reset()
  })

  afterAll(async () => {
    await closeDbContract()
  })

  const input = (steamId = '') => ({
    name: '建档契约',
    vndbId: '',
    vndbRelationId: '',
    bangumiId: '',
    steamId,
    dlsiteCode: '',
    officialLink: '',
    pvLink: '',
    dlsiteCircleName: '',
    dlsiteCircleLink: '',
    vndbTags: [],
    vndbDevelopers: [],
    bangumiTags: [],
    bangumiDevelopers: [],
    steamTags: [],
    steamDevelopers: [],
    dlsiteTags: [],
    alias: ['别名一'],
    tag: [],
    banner,
    introduction: '这是一段足够长的游戏介绍文本',
    released: '2026-01-01',
    contentLimit: 'nsfw'
  })

  const uploadedKeys = () =>
    s3.uploadImageToS3.mock.calls.map(([key]) => key as string)
  const gameIdOfKey = (key: string) => Number(BANNER_KEY.exec(key)?.[1])

  it('行用预取的 id 建, 指针指向上传的主图; 之后按默认值建的行不会撞号', async () => {
    const res = await createGalgame(input(), userId)

    expect(res).toEqual({
      id: expect.any(Number),
      uniqueId: expect.any(String)
    })
    const game = await prisma.orm.public.game
      .where({ unique_id: (res as { uniqueId: string }).uniqueId })
      .select('id', 'banner')
      .firstOrThrow()
    // 建档页拿应答里的 id 上传截图: 它就是建出来的那一行
    expect((res as { id: number }).id).toBe(game.id)
    const [mainKey] = uploadedKeys()
    expect(gameIdOfKey(mainKey)).toBe(game.id)
    expect(game.banner).toBe(
      `${process.env.KUN_VISUAL_NOVEL_IMAGE_BED_URL}/${mainKey}`
    )

    const next = await prisma.orm.public.game.select('id').create({
      unique_id: randomUUID().slice(0, 8),
      name: '按默认值取号',
      user_id: userId
    })
    expect(next.id).toBeGreaterThan(game.id)
  }, 30000)

  it('上传封面期间没有打开的事务', async () => {
    const openTransactions: number[] = []
    s3.uploadImageToS3.mockImplementation(async () => {
      const [row] = await prisma.query(
        kunSql`
          SELECT count(*) AS count FROM pg_stat_activity
          WHERE datname = current_database() AND pid <> pg_backend_pid()
            AND state LIKE 'idle in transaction%'
        `
          .returnsRow({ count: 'pg/int8number@1' })
          .build()
      )
      openTransactions.push(row.count)
    })

    await createGalgame(input(), userId)

    // 主图、小图、卡片图各一次
    expect(openTransactions).toEqual([0, 0, 0])
  }, 30000)

  it('并发填同一个 Steam ID: 一方建成, 另一方得到文案且封面被回收', async () => {
    // 两边都到了上传这一步才放行: 预检都已通过, 冲突只能由唯一索引发现
    let release!: () => void
    const bothUploading = new Promise<void>((resolve) => (release = resolve))
    s3.uploadImageToS3.mockImplementation(async () => {
      if (new Set(uploadedKeys().map(gameIdOfKey)).size === 2) {
        release()
      }
      await bothUploading
    })

    const results = await Promise.all([
      createGalgame(input('654321'), userId),
      createGalgame(input('654321'), userId)
    ])

    expect(results.filter((res) => res === TAKEN)).toHaveLength(1)
    const games = await prisma.orm.public.game
      .where({ user_id: userId })
      .select('id')
      .all()
    expect(games).toHaveLength(1)

    const loserKeys = uploadedKeys().filter(
      (key) => gameIdOfKey(key) !== games[0].id
    )
    expect(loserKeys).toHaveLength(3)
    // 入队之后立即踢一次消费, 不等它
    await vi.waitFor(async () => {
      expect(await kunCount(prisma.orm.public.s3_deletion_outbox)).toBe(0)
    })
    const deleted: string[] = s3.deleteFilesFromS3.mock.calls.flatMap(
      ([keys]) => keys
    )
    // 回收按版本目录的全部 key 入队, 比上传的多一张没写过的原图 (banner-full)
    expect(deleted).toHaveLength(4)
    expect(deleted).toEqual(expect.arrayContaining(loserKeys))
    expect(deleted.some((key) => key.startsWith(`patch/${games[0].id}/`))).toBe(
      false
    )

    // 奖励与当日图片计数只记建成的那一次
    const user = await prisma.orm.public.user
      .where({ id: userId })
      .select('moemoepoint', 'daily_image_count')
      .firstOrThrow()
    expect(user).toEqual({ moemoepoint: 3, daily_image_count: 1 })
  }, 30000)
})
