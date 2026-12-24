import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'

const {
  findRatingMock,
  findAdminMock,
  transactionMock,
  createLogMock,
  planTextModerationMock,
  editRatingMock
} = vi.hoisted(() => ({
  findRatingMock: vi.fn(),
  findAdminMock: vi.fn(),
  transactionMock: vi.fn(),
  createLogMock: vi.fn(),
  planTextModerationMock: vi.fn(),
  editRatingMock: vi.fn()
}))

const transactionClient = {
  admin_log: { create: createLogMock }
}

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_rating: { first: findRatingMock },
    user: { first: findAdminMock },
    transaction: transactionMock
  })
)

vi.mock('~/server/moderation/submit', () => ({
  planTextModeration: planTextModerationMock
}))

// 锁行、写入、统计重算与缓存失效由编辑命令自己的测试覆盖; 这里只看后台入口怎么用它
vi.mock('~/server/content/rating/edit', () => ({
  editRating: editRatingMock
}))

import { ratingSubject } from '~/server/moderation/subject'
import { updateRating } from '~/app/api/admin/rating/update'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

const created = new Date('2026-01-01T00:00:00.000Z')
const SKIP = { queue: false, intercept: false, dryRun: false }

beforeEach(() => {
  vi.resetAllMocks()
  findRatingMock.mockResolvedValue({
    id: 1,
    recommend: 'yes',
    overall: 8,
    play_status: 'finished_main',
    short_summary: 'old',
    spoiler_level: 'none',
    status: 0,
    user_id: 101,
    game_id: 10,
    created,
    updated: created
  })
  planTextModerationMock.mockResolvedValue(SKIP)
  editRatingMock.mockResolvedValue({ row: { id: 1 }, skipped: undefined })
  createLogMock.mockResolvedValue({})
  transactionMock.mockImplementation(
    async (callback: (tx: typeof transactionClient) => Promise<unknown>) =>
      callback(transactionClient)
  )
})

describe('updateRating', () => {
  it('updates only short_summary, without a guard, and logs the old rating', async () => {
    await expect(
      updateRating(
        { ratingId: 1, shortSummary: 'new' },
        kunTestActor({ uid: 99, role: 4, name: 'admin' })
      )
    ).resolves.toEqual({})
    // 操作者取自会话 (kunRoute 的 actor), 服务不再为拼文案重查 user
    expect(findAdminMock).not.toHaveBeenCalled()

    // 参数整体精确匹配: 只写短评; 后台编辑不设守卫 (隐藏、待审的评价都能改)
    expect(editRatingMock).toHaveBeenCalledTimes(1)
    expect(editRatingMock).toHaveBeenCalledWith(
      expect.objectContaining({ tx: kunTxDouble(transactionClient) }),
      1,
      { data: { short_summary: 'new' }, moderation: SKIP }
    )

    expect(createLogMock).toHaveBeenCalledTimes(1)
    expect(createLogMock.mock.calls[0][0].data.content).toContain(
      '管理员 admin 更新了一条评价的简评'
    )
    expect(createLogMock.mock.calls[0][0].data.content).toContain(
      '"short_summary":"old"'
    )
    expect(createLogMock.mock.calls).toEqual([
      [
        {
          data: {
            type: 'update',
            user_id: 99,
            actor_name: 'admin',
            content:
              '管理员 admin 更新了一条评价的简评\n原评价: {"id":1,"recommend":"yes","overall":8,"play_status":"finished_main","short_summary":"old","spoiler_level":"none","status":0,"user_id":101,"game_id":10,"created":"2026-01-01T00:00:00.000Z","updated":"2026-01-01T00:00:00.000Z"}'
          }
        }
      ]
    ])
  })

  // 送审豁免只看操作者的真实角色 (超级管理员豁免), 后台入口不另开口子
  it.each([4, 3] as const)(
    '以操作者的真实角色与编辑前的短评交给预筛 (role %i)',
    async (role) => {
      const actor = kunTestActor({ uid: 99, role })
      await updateRating({ ratingId: 1, shortSummary: 'new' }, actor)

      expect(planTextModerationMock).toHaveBeenCalledWith(
        ratingSubject('new'),
        { actor, previous: ratingSubject('old') }
      )
      // 交下去的就是调用方给的操作者 (同一对象), 不是入口按固定角色另造的
      expect(planTextModerationMock.mock.calls[0][1].actor).toBe(actor)
    }
  )

  it('returns an error message when the rating does not exist', async () => {
    findRatingMock.mockResolvedValue(null)

    await expect(
      updateRating(
        { ratingId: 1, shortSummary: 'new' },
        kunTestActor({ uid: 99, role: 4 })
      )
    ).resolves.toBe('未找到对应的评价')
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('评价在行锁下已不存在时报未找到, 不记日志', async () => {
    editRatingMock.mockResolvedValue({
      row: undefined,
      skipped: { id: 1, reason: 'gone' }
    })

    await expect(
      updateRating(
        { ratingId: 1, shortSummary: 'new' },
        kunTestActor({ uid: 99, role: 4 })
      )
    ).resolves.toBe('未找到对应的评价')
    expect(createLogMock).not.toHaveBeenCalled()
  })
})
