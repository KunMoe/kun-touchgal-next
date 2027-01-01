import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'
import sharp from 'sharp'
import { uniqueViolation } from '~/prisma/__tests__/support/dbErrors'

const {
  uploadImageToS3Mock,
  deleteFileFromS3Mock,
  enqueueS3DeletionMock,
  kickS3DeletionDrainMock,
  gameFindFirstMock,
  gameFindUniqueMock,
  reserveGameIdMock,
  transactionMock,
  gameCreateMock,
  ratingStatCreateMock,
  aliasCreateManyMock,
  userUpdateMock,
  ledgerCreateManyMock,
  enqueueSearchOutboxMock,
  kickSearchOutboxDrainMock,
  invalidateUserSessionMock,
  processSubmittedExternalDataMock,
  postToIndexNowMock
} = vi.hoisted(() => ({
  uploadImageToS3Mock: vi.fn(),
  deleteFileFromS3Mock: vi.fn(),
  enqueueS3DeletionMock: vi.fn(),
  kickS3DeletionDrainMock: vi.fn(),
  gameFindFirstMock: vi.fn(),
  gameFindUniqueMock: vi.fn(),
  reserveGameIdMock: vi.fn(),
  transactionMock: vi.fn(),
  gameCreateMock: vi.fn(),
  ratingStatCreateMock: vi.fn(),
  aliasCreateManyMock: vi.fn(),
  userUpdateMock: vi.fn(),
  ledgerCreateManyMock: vi.fn(),
  enqueueSearchOutboxMock: vi.fn(),
  kickSearchOutboxDrainMock: vi.fn(),
  invalidateUserSessionMock: vi.fn(),
  processSubmittedExternalDataMock: vi.fn(),
  postToIndexNowMock: vi.fn()
}))

const transactionClient = {
  game: { create: gameCreateMock },
  game_rating_stat: { create: ratingStatCreateMock },
  game_alias: { createAndCount: aliasCreateManyMock },
  user: { updateFirst: userUpdateMock },
  point_ledger: { createAndCount: ledgerCreateManyMock }
}

vi.mock('~/lib/s3', () => ({
  uploadImageToS3: uploadImageToS3Mock,
  deleteFileFromS3: deleteFileFromS3Mock
}))

vi.mock('~/server/storage/s3Outbox', () => ({
  enqueueS3Deletion: enqueueS3DeletionMock,
  kickS3DeletionDrain: kickS3DeletionDrainMock
}))

vi.mock('~/prisma/index', async () => {
  const { firstById, prismaModule } =
    await import('~/prisma/__tests__/support/prismaDouble')
  return prismaModule({
    game: { first: firstById(gameFindUniqueMock, gameFindFirstMock) },
    query: reserveGameIdMock,
    transaction: transactionMock
  })
})

vi.mock('~/server/search/sync', () => ({
  enqueueSearchOutbox: enqueueSearchOutboxMock,
  kickSearchOutboxDrain: kickSearchOutboxDrainMock
}))

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: invalidateUserSessionMock
}))

vi.mock('~/app/api/edit/processExternalData', () => ({
  processSubmittedExternalData: processSubmittedExternalDataMock
}))

vi.mock('~/app/api/edit/_postToIndexNow', () => ({
  postToIndexNow: postToIndexNowMock
}))

import { prisma } from '~/prisma/index'
import { createGalgame } from '../create'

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

const makeInput = (banner: ArrayBuffer) => ({
  name: '测试 Galgame',
  vndbId: '',
  vndbRelationId: '',
  bangumiId: '',
  steamId: '',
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
  tag: ['标签一'],
  banner,
  introduction: '这是一段足够长的游戏介绍文本',
  released: '2026-01-01',
  contentLimit: 'nsfw'
})

// 封面写进随机版本目录 patch/42/banner/{uuid}/ (newGameBannerSet): 从实际写入的主图 key 取目录
const VERSION_DIR = /^patch\/42\/banner\/[0-9a-f-]{36}$/
const bannerDir = () => {
  const [mainKey] = uploadImageToS3Mock.mock.calls[0] as [string]
  return mainKey.replace(/\/banner\.avif$/, '')
}
const bannerKeys = () => [
  `${bannerDir()}/banner.avif`,
  `${bannerDir()}/banner-mini.avif`,
  `${bannerDir()}/banner-card.avif`,
  `${bannerDir()}/banner-full.avif`
]

// 没建成时回收这个版本的全部 key (没写的 full 删了也成功): 经删除写出箱, 用事务外的 client
// (事务已回滚或没开起来), 真正删之前还会按指针判一次在不在用
const expectBannerRecycled = () => {
  expect(bannerDir()).toMatch(VERSION_DIR)
  expect(enqueueS3DeletionMock.mock.calls).toEqual([[prisma, bannerKeys()]])
  expect(kickS3DeletionDrainMock).toHaveBeenCalledTimes(1)
  expect(deleteFileFromS3Mock).not.toHaveBeenCalled()
}

// 忠实模拟 Prisma 交互式事务的提交语义: 回调 resolve 即提交(哪怕 resolve 的是表示
// 业务错误的字符串), 只有抛出才回滚. 断言 committed 才能区分"回滚"与"提交了半成品",
// 只断言返回值的话两者长得一模一样 —— 而那正是本文件守护的缺陷类
let committed = false

describe('createGalgame', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    committed = false
    uploadImageToS3Mock.mockResolvedValue(undefined)
    deleteFileFromS3Mock.mockResolvedValue(undefined)
    gameFindFirstMock.mockResolvedValue(null)
    // 补偿清理的守卫查询: 默认 null = 事务确已回滚
    gameFindUniqueMock.mockResolvedValue(null)
    reserveGameIdMock.mockResolvedValue([{ id: 42 }])
    gameCreateMock.mockResolvedValue({ id: 42 })
    transactionMock.mockImplementation(
      async (callback: (tx: typeof transactionClient) => unknown) => {
        const result = await callback(transactionClient)
        committed = true
        return result
      }
    )
  })

  it('banner 编码失败时不取号、不上传、不开启事务', async () => {
    const bomb = await createPng(8000, 7000) // 56M > 50M 像素上限

    const res = await createGalgame(makeInput(bomb), 1)

    expect(res).toBe('图片尺寸过大')
    expect(reserveGameIdMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
    expect(gameCreateMock).not.toHaveBeenCalled()
    expect(uploadImageToS3Mock).not.toHaveBeenCalled()
  }, 30000)

  it('S3 上传失败时抛出, 不开启事务, 回收已写的对象', async () => {
    const image = await createPng(400, 300)
    uploadImageToS3Mock.mockRejectedValue(new Error('S3 down'))

    await expect(createGalgame(makeInput(image), 1)).rejects.toThrow('S3 down')
    expect(transactionMock).not.toHaveBeenCalled()
    // 部分写入成功也要回收: 全部 key 都入队
    expectBannerRecycled()
  }, 30000)

  it('bangumi_id 预检命中时返回重复提示, 不开启事务', async () => {
    const image = await createPng(400, 300)
    gameFindFirstMock.mockResolvedValue({ unique_id: 'deadbeef' })

    const res = await createGalgame(
      { ...makeInput(image), bangumiId: '123456' },
      1
    )

    expect(res).toBe('Galgame Bangumi ID 与游戏 ID 为 deadbeef 的游戏重复')
    expect(gameFindFirstMock).toHaveBeenCalledWith({
      where: { bangumi_id: 123456 },
      select: { unique_id: true }
    })
    expect(transactionMock).not.toHaveBeenCalled()
  }, 30000)

  it('单独 vndb_id (relation 为空) 预检命中时返回重复提示, 查询须按 null 精确匹配形态', async () => {
    const image = await createPng(400, 300)
    gameFindFirstMock.mockResolvedValue({ unique_id: 'deadbeef' })

    const res = await createGalgame(
      { ...makeInput(image), vndbId: 'V19658' },
      1
    )

    expect(res).toBe('Galgame VNDB ID 与游戏 ID 为 deadbeef 的游戏重复')
    // vndb_relation_id 必须显式为 null: 裸单字段查询会把 (v, r) 形态的行也判为
    // 重复, 错误拦截"同 vndb_id 不同 relation"的合法共存
    expect(gameFindFirstMock).toHaveBeenCalledWith({
      where: { vndb_id: 'v19658', vndb_relation_id: null },
      select: { unique_id: true }
    })
    expect(transactionMock).not.toHaveBeenCalled()
  }, 30000)

  it('单独 relation_id (vndb_id 为空) 预检命中时返回重复提示, 不开启事务', async () => {
    const image = await createPng(400, 300)
    gameFindFirstMock.mockResolvedValue({ unique_id: 'deadbeef' })

    const res = await createGalgame(
      { ...makeInput(image), vndbRelationId: 'R57171' },
      1
    )

    expect(res).toBe(
      'Galgame VNDB Relation ID 与游戏 ID 为 deadbeef 的游戏重复'
    )
    expect(gameFindFirstMock).toHaveBeenCalledWith({
      where: { vndb_id: null, vndb_relation_id: 'r57171' },
      select: { unique_id: true }
    })
    expect(transactionMock).not.toHaveBeenCalled()
  }, 30000)

  it('预检与 create 之间的并发窗口撞唯一索引时翻成字符串而非 500', async () => {
    const image = await createPng(400, 300)
    gameCreateMock.mockRejectedValue(uniqueViolation())

    const res = await createGalgame(
      { ...makeInput(image), steamId: '654321' },
      1
    )

    expect(res).toBe('您填写的外部 ID 已经被其它 Galgame 使用, 请检查后重试')
    expect(committed).toBe(false)
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
    expect(kickSearchOutboxDrainMock).not.toHaveBeenCalled()
    // 撞上时封面已经传完
    expectBannerRecycled()
  }, 30000)

  it('事务内步骤失败时回收已上传的封面', async () => {
    const image = await createPng(400, 300)
    ratingStatCreateMock.mockRejectedValueOnce(new Error('db glitch'))

    await expect(createGalgame(makeInput(image), 1)).rejects.toThrow(
      'db glitch'
    )
    expect(committed).toBe(false)
    expectBannerRecycled()
  }, 30000)

  // 封面在事务之前就已上传: 清理登记在回调里的话, 回调没有执行就没有人回收
  it('事务没开起来 (拿不到连接) 时同样回收', async () => {
    const image = await createPng(400, 300)
    transactionMock.mockRejectedValue(new Error('pool timeout'))

    await expect(createGalgame(makeInput(image), 1)).rejects.toThrow(
      'pool timeout'
    )
    expect(gameCreateMock).not.toHaveBeenCalled()
    expectBannerRecycled()
  }, 30000)

  it('commit 抛错而 game 行已指向这个版本 (其实提交了) 时不回收', async () => {
    const image = await createPng(400, 300)
    transactionMock.mockImplementation(
      async (callback: (tx: typeof transactionClient) => unknown) => {
        await callback(transactionClient)
        throw new Error('connection reset')
      }
    )
    gameFindUniqueMock.mockImplementation(async () => ({
      banner: gameCreateMock.mock.calls[0][0].data.banner
    }))

    await expect(createGalgame(makeInput(image), 1)).rejects.toThrow(
      'connection reset'
    )
    expect(gameFindUniqueMock).toHaveBeenCalledWith({
      where: { id: 42 },
      select: { banner: true }
    })
    expect(enqueueS3DeletionMock).not.toHaveBeenCalled()
    expect(kickS3DeletionDrainMock).not.toHaveBeenCalled()
  }, 30000)

  it('唯一约束违例之外的错误继续抛出', async () => {
    const image = await createPng(400, 300)
    gameCreateMock.mockRejectedValue(new Error('connection lost'))

    await expect(createGalgame(makeInput(image), 1)).rejects.toThrow(
      'connection lost'
    )
  }, 30000)

  it('正常图片走完整条创建链路', async () => {
    const image = await createPng(400, 300)

    const res = await createGalgame(makeInput(image), 1)

    expect(typeof res).toBe('object')
    expect(committed).toBe(true)
    // 事务里只剩数据库写入, 用默认超时; 执行器自己的选项不能混进 Prisma 的事务选项
    expect(transactionMock.mock.calls).toEqual([[expect.any(Function)]])
    // 取号 → 上传 → 开事务: 上传期间不占着数据库连接
    const [reserved] = reserveGameIdMock.mock.invocationCallOrder
    const uploads = uploadImageToS3Mock.mock.invocationCallOrder
    const [began] = transactionMock.mock.invocationCallOrder
    expect(reserved).toBeLessThan(Math.min(...uploads))
    expect(Math.max(...uploads)).toBeLessThan(began)
    expect(gameCreateMock).toHaveBeenCalledTimes(1)
    // 没填官方链接与 PV 链接: 可空列存 NULL, 不存空串
    expect(gameCreateMock.mock.calls[0][0].data.official_link).toBeNull()
    expect(gameCreateMock.mock.calls[0][0].data.pv_link).toBeNull()
    expect(uploadImageToS3Mock).toHaveBeenCalledTimes(3)
    expect(bannerDir()).toMatch(VERSION_DIR)
    expect(uploadImageToS3Mock.mock.calls.map(([key]) => key)).toEqual(
      bannerKeys().slice(0, 3)
    )
    // 行用预先取好的 id 建, 指针就是写入的主图地址, 不再回写一次
    expect(gameCreateMock.mock.calls[0][0].data).toMatchObject({
      id: 42,
      banner: `${process.env.KUN_VISUAL_NOVEL_IMAGE_BED_URL}/${bannerDir()}/banner.avif`
    })
    expect(enqueueS3DeletionMock).not.toHaveBeenCalled()
    expect(ratingStatCreateMock).toHaveBeenCalledTimes(1)
    expect(aliasCreateManyMock).toHaveBeenCalledTimes(1)
    // 发布奖励与封面占用的当日图片计数同一条 UPDATE, 奖励在同一个事务里记一行流水
    expect(userUpdateMock.mock.calls).toEqual([
      [
        {
          where: { id: 1 },
          data: {
            daily_image_count: { increment: 1 },
            moemoepoint: { increment: 3 }
          }
        }
      ]
    ])
    expect(ledgerCreateManyMock.mock.calls).toEqual([
      [{ data: [{ user_id: 1, delta: 3, reason: 'galgame_publish' }] }]
    ])
    expect(enqueueSearchOutboxMock).toHaveBeenCalledWith(
      kunTxDouble(transactionClient),
      42
    )
    expect(invalidateUserSessionMock).toHaveBeenCalledWith(1)
    expect(processSubmittedExternalDataMock).toHaveBeenCalledTimes(1)
    expect(kickSearchOutboxDrainMock).toHaveBeenCalledTimes(1)
  }, 30000)

  // 入队归入库函数 (它写完之后自己入一次), 路由只在它返回之后踢一次消费
  it('入库函数返回之后才踢搜索出箱的消费', async () => {
    const image = await createPng(400, 300)
    const events: string[] = []
    processSubmittedExternalDataMock.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      events.push('ingested')
    })
    kickSearchOutboxDrainMock.mockImplementationOnce(() => {
      events.push('kick')
    })

    await createGalgame(makeInput(image), 1)

    expect(events).toEqual(['ingested', 'kick'])
  }, 30000)

  it('官方链接去掉首尾空白后写进 game 行', async () => {
    const image = await createPng(400, 300)

    await createGalgame(
      { ...makeInput(image), officialLink: ' https://example.com/game ' },
      1
    )

    expect(gameCreateMock.mock.calls[0][0].data.official_link).toBe(
      'https://example.com/game'
    )
  }, 30000)

  it('PV 视频链接去掉首尾空白后写进 game 行', async () => {
    const image = await createPng(400, 300)

    await createGalgame(
      { ...makeInput(image), pvLink: ' https://example.com/pv.mp4 ' },
      1
    )

    expect(gameCreateMock.mock.calls[0][0].data.pv_link).toBe(
      'https://example.com/pv.mp4'
    )
  }, 30000)

  it('DLsite 标签随外部来源透传, 不混入手动标签', async () => {
    const image = await createPng(400, 300)

    await createGalgame({ ...makeInput(image), dlsiteTags: ['純愛'] }, 1)

    expect(processSubmittedExternalDataMock).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ dlsiteTags: ['純愛'] }),
      // 建档时手动标签全部是新增, 没有可移除的
      { removeTagIds: [], addTagNames: ['标签一'] },
      1
    )
  }, 30000)
})
