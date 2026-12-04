import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  findStampMock,
  upsertStampMock,
  advanceStampMock,
  resetUsersMock,
  transactionMock,
  invalidateAllUserSessionsMock,
  kunLogMock
} = vi.hoisted(() => ({
  findStampMock: vi.fn(),
  upsertStampMock: vi.fn(),
  advanceStampMock: vi.fn(),
  resetUsersMock: vi.fn(),
  transactionMock: vi.fn(),
  invalidateAllUserSessionsMock: vi.fn(),
  kunLogMock: vi.fn()
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    admin_setting: { findUnique: findStampMock, upsert: upsertStampMock },
    $transaction: transactionMock
  }
}))

// resetDailyTask 经作业层 (server/jobs/lease.ts) 间接 import ~/lib/redis，mock 掉避免真实连接
vi.mock('~/lib/redis', () => ({
  acquireKvLock: vi.fn(),
  releaseKvLock: vi.fn(),
  renewKvLock: vi.fn()
}))

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateAllUserSessions: invalidateAllUserSessionsMock
}))

vi.mock('~/lib/log.server', () => ({ kunLog: kunLogMock }))

import {
  DAILY_RESET_DAY_KEY,
  resetDailyJob,
  resetDailyStats,
  runDailyResetIfDue
} from '~/server/tasks/resetDailyTask'

// 北京时间 2026-11-14 00:00:30
const NOW = new Date('2026-11-13T16:00:30.000Z').getTime()
const TODAY = 20261114
const YESTERDAY = 20261113

const tx = {
  admin_setting: { updateMany: advanceStampMock },
  user: { updateMany: resetUsersMock }
}

// 回调 resolve 才算提交: 写成 (cb) => cb(tx) 的话, 「回调抛错」与「回调正常返回」在断言上
// 没有区别, 清零失败却照样推进日戳的实现也能通过
let attempts: { committed: boolean; options: unknown }[]

const storedStamp = (value: unknown) =>
  findStampMock.mockResolvedValue(value === undefined ? null : { value })

beforeEach(() => {
  vi.resetAllMocks()
  attempts = []
  transactionMock.mockImplementation(
    async (run: (client: typeof tx) => Promise<unknown>, options: unknown) => {
      const attempt = { committed: false, options }
      attempts.push(attempt)
      const value = await run(tx)
      attempt.committed = true
      return value
    }
  )
  advanceStampMock.mockResolvedValue({ count: 1 })
  resetUsersMock.mockResolvedValue({ count: 3 })
  invalidateAllUserSessionsMock.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('resetDailyStats 只重写三列任一非 0 的行', () => {
  it('updateMany 带 where.OR 三条 not:0，不全表重写、不污染 @updatedAt', async () => {
    await expect(resetDailyStats(tx as never)).resolves.toBe(3)

    expect(resetUsersMock).toHaveBeenCalledTimes(1)
    expect(resetUsersMock).toHaveBeenCalledWith({
      where: {
        OR: [
          { daily_image_count: { not: 0 } },
          { daily_check_in: { not: 0 } },
          { daily_upload_size: { not: 0 } }
        ]
      },
      data: {
        daily_image_count: 0,
        daily_check_in: 0,
        daily_upload_size: 0
      }
    })
  })
})

describe('runDailyResetIfDue', () => {
  it('读的是 admin_setting 里的日戳行', async () => {
    storedStamp(TODAY)

    await runDailyResetIfDue(NOW)

    expect(findStampMock).toHaveBeenCalledWith({
      where: { key: DAILY_RESET_DAY_KEY },
      select: { value: true }
    })
    expect(DAILY_RESET_DAY_KEY).toBe('daily_reset_day')
  })

  // 第一次运行: 旧的 0 点作业今天已经清过, 再清一次等于白送一轮额度与签到
  it('没有日戳行: 只记下今天, 不清零、不失效会话', async () => {
    storedStamp(undefined)

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('seeded')

    expect(upsertStampMock).toHaveBeenCalledTimes(1)
    expect(upsertStampMock).toHaveBeenCalledWith({
      where: { key: DAILY_RESET_DAY_KEY },
      create: { key: DAILY_RESET_DAY_KEY, value: TODAY },
      update: { value: TODAY }
    })
    expect(transactionMock).not.toHaveBeenCalled()
    expect(resetUsersMock).not.toHaveBeenCalled()
    expect(invalidateAllUserSessionsMock).not.toHaveBeenCalled()
    expect(kunLogMock).toHaveBeenCalledWith('job.daily_reset', {
      outcome: 'seeded',
      day: TODAY
    })
  })

  it.each([
    ['字符串', '20261113'],
    ['小数', 20261113.5],
    ['null', null],
    ['对象', { day: YESTERDAY }]
  ])('日戳的值不是整数 (%s): 同样只记下今天', async (_label, value) => {
    storedStamp(value)

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('seeded')

    expect(upsertStampMock).toHaveBeenCalledTimes(1)
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('日戳等于今天: 没有任何写入', async () => {
    storedStamp(TODAY)

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('not-due')

    expect(upsertStampMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
    expect(invalidateAllUserSessionsMock).not.toHaveBeenCalled()
    expect(kunLogMock).not.toHaveBeenCalled()
  })

  // 时钟回拨: 日戳比今天新。按「不等于今天」判的话这里会再清一次
  it('日戳大于今天: 没有任何写入', async () => {
    storedStamp(20261115)

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('not-due')

    expect(upsertStampMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('日戳是昨天: 以读到的旧值为条件推进日戳, 同一个事务里清零', async () => {
    storedStamp(YESTERDAY)

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('reset')

    expect(attempts).toEqual([
      { committed: true, options: { timeout: 60_000 } }
    ])
    expect(advanceStampMock).toHaveBeenCalledTimes(1)
    expect(advanceStampMock).toHaveBeenCalledWith({
      where: { key: DAILY_RESET_DAY_KEY, value: { equals: YESTERDAY } },
      data: { value: TODAY }
    })
    expect(resetUsersMock).toHaveBeenCalledTimes(1)
    expect(advanceStampMock.mock.invocationCallOrder[0]).toBeLessThan(
      resetUsersMock.mock.invocationCallOrder[0]
    )
    expect(upsertStampMock).not.toHaveBeenCalled()
    expect(kunLogMock).toHaveBeenCalledWith('job.daily_reset', {
      outcome: 'reset',
      day: TODAY,
      from: YESTERDAY,
      rows: 3
    })
  })

  it('清零提交之后才失效全部会话缓存', async () => {
    storedStamp(YESTERDAY)
    let committedWhenInvalidated: boolean | undefined
    invalidateAllUserSessionsMock.mockImplementation(async () => {
      committedWhenInvalidated = attempts[0]?.committed
    })

    await runDailyResetIfDue(NOW)

    expect(invalidateAllUserSessionsMock).toHaveBeenCalledTimes(1)
    expect(committedWhenInvalidated).toBe(true)
  })

  // 停了好几天的 cron 重新起来: 一步跳到今天, 清一次, 不逐天补
  it('日戳落后好几天: 只清零一次, 直接推进到今天', async () => {
    storedStamp(20261109)

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('reset')

    expect(advanceStampMock).toHaveBeenCalledWith({
      where: { key: DAILY_RESET_DAY_KEY, value: { equals: 20261109 } },
      data: { value: TODAY }
    })
    expect(resetUsersMock).toHaveBeenCalledTimes(1)
  })

  it('推进日戳命中 0 行 (别的执行者先推进了): 不清零、不失效会话', async () => {
    storedStamp(YESTERDAY)
    advanceStampMock.mockResolvedValue({ count: 0 })

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('lost-race')

    expect(resetUsersMock).not.toHaveBeenCalled()
    expect(invalidateAllUserSessionsMock).not.toHaveBeenCalled()
    expect(kunLogMock).toHaveBeenCalledWith('job.daily_reset', {
      outcome: 'lost-race',
      day: TODAY,
      from: YESTERDAY
    })
  })

  it('清零抛错: 事务不提交 (日戳不前进), 不失效会话, 错误原样抛出', async () => {
    storedStamp(YESTERDAY)
    const failure = new Error('deadlock detected')
    resetUsersMock.mockRejectedValue(failure)

    await expect(runDailyResetIfDue(NOW)).rejects.toBe(failure)

    expect(attempts).toHaveLength(1)
    expect(attempts[0].committed).toBe(false)
    expect(invalidateAllUserSessionsMock).not.toHaveBeenCalled()
    expect(kunLogMock).not.toHaveBeenCalledWith(
      'job.daily_reset',
      expect.anything()
    )
  })

  // 日戳已经推进, 失效再失败也不该让这一拍算失败: 缓存条目自己会过期
  it('失效会话缓存失败: 仍然算清零完成', async () => {
    storedStamp(YESTERDAY)
    invalidateAllUserSessionsMock.mockRejectedValue(new Error('redis down'))

    await expect(runDailyResetIfDue(NOW)).resolves.toBe('reset')

    expect(attempts[0].committed).toBe(true)
    expect(kunLogMock).toHaveBeenCalledWith(
      'tx.settle_failed',
      { tx: 'job.resetDaily', stage: 'sessions' },
      expect.any(Error)
    )
  })

  describe('「今天」是站点日 (UTC+8), 不随进程的时区变', () => {
    it.each(['UTC', 'America/Los_Angeles', 'Asia/Shanghai'])(
      'TZ=%s: 北京时间 0 点之前不清, 0 点整就清',
      async (timezone) => {
        vi.stubEnv('TZ', timezone)
        storedStamp(YESTERDAY)

        await expect(
          runDailyResetIfDue(new Date('2026-11-13T15:59:59.999Z').getTime())
        ).resolves.toBe('not-due')
        await expect(
          runDailyResetIfDue(new Date('2026-11-13T16:00:00.000Z').getTime())
        ).resolves.toBe('reset')

        expect(advanceStampMock).toHaveBeenCalledWith({
          where: { key: DAILY_RESET_DAY_KEY, value: { equals: YESTERDAY } },
          data: { value: TODAY }
        })
      }
    )
  })

  it('不传时刻时取当前时刻', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    storedStamp(YESTERDAY)
    try {
      await expect(runDailyResetIfDue()).resolves.toBe('reset')
    } finally {
      vi.useRealTimers()
    }

    expect(advanceStampMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: { value: TODAY } })
    )
  })
})

describe('resetDailyJob', () => {
  // 0 点只响一次的写法 (0 0 * * *) 错过那一拍就丢一整天; 每分钟问一次才补得回来。
  // 不占 Redis 的锁或标记: 跨进程的「只清一次」由日戳的条件更新保证
  it('每分钟一拍, 不声明租约', () => {
    expect(resetDailyJob).toEqual({
      name: 'reset_daily',
      schedule: '* * * * *',
      run: expect.any(Function)
    })
  })

  it('这一拍做的就是 runDailyResetIfDue', async () => {
    storedStamp(undefined)

    await resetDailyJob.run({} as never)

    expect(upsertStampMock).toHaveBeenCalledTimes(1)
  })
})
