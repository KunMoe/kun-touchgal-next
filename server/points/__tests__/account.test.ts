import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  kunPrismaDouble,
  kunTxDouble
} from '~/prisma/__tests__/support/prismaDouble'

const { randomMock } = vi.hoisted(() => ({ randomMock: vi.fn() }))
vi.mock('~/utils/random', () => ({ randomNormalInt: randomMock }))

import { LIKE_OFFSET_WINDOW_MS } from '~/constants/points'
import { KunRowMissingError } from '~/server/db/rows'
import * as account from '~/server/points/account'
import {
  adjustPoints,
  claimCheckIn,
  creditGalgamePublish,
  creditPoints,
  reverseCredit,
  revokeCredits,
  spendOnConversation,
  spendOnRename,
  spendOnShopOrder
} from '~/server/points/account'
import type { KunTx } from '~/prisma/createClient'

// 只记录发出的 Prisma 调用: 守卫与融合列必须在同一条语句的 where / data 里;
// 余额真的变了才在同一个客户端上写流水 (取消点赞能抵消时是删一行), 排在余额语句之后
const db = {
  user: { updateFirst: vi.fn(), updateAndCount: vi.fn() },
  point_ledger: {
    createAndCount: vi.fn(),
    first: vi.fn(),
    deleteFirst: vi.fn()
  },
  execute: vi.fn()
}
const tx = kunTxDouble(db)

beforeEach(() => {
  vi.resetAllMocks()
  db.user.updateFirst.mockResolvedValue({ moemoepoint: 0 })
  db.user.updateAndCount.mockResolvedValue(1)
  db.point_ledger.createAndCount.mockResolvedValue(1)
  db.point_ledger.first.mockResolvedValue(null)
})

interface LedgerRow {
  user_id: number
  delta: number
  reason: string
}

// 流水恰好写了一次 (一条 INSERT 带全部行), 而且排在全部余额语句之后
const expectLedger = (rows: LedgerRow[]) => {
  expect(db.point_ledger.createAndCount.mock.calls).toEqual([[{ data: rows }]])
  const balance = [
    ...db.user.updateFirst.mock.invocationCallOrder,
    ...db.user.updateAndCount.mock.invocationCallOrder
  ]
  expect(balance.length).toBeGreaterThan(0)
  expect(
    db.point_ledger.createAndCount.mock.invocationCallOrder[0]
  ).toBeGreaterThan(Math.max(...balance))
}

const expectNoStatements = () => {
  expect(db.user.updateFirst).not.toHaveBeenCalled()
  expect(db.user.updateAndCount).not.toHaveBeenCalled()
  expect(db.point_ledger.createAndCount).not.toHaveBeenCalled()
  expect(db.point_ledger.first).not.toHaveBeenCalled()
  expect(db.point_ledger.deleteFirst).not.toHaveBeenCalled()
  expect(db.execute).not.toHaveBeenCalled()
}

describe('无守卫的发放与收回', () => {
  it.each([
    ['resource_publish', 3],
    ['like_received', 1]
  ] as const)('creditPoints %s 加 %i', async (reason, credit) => {
    await creditPoints(tx, 7, reason)

    expect(db.user.updateFirst.mock.calls).toEqual([
      [{ where: { id: 7 }, data: { moemoepoint: { increment: credit } } }]
    ])
    expectLedger([{ user_id: 7, delta: credit, reason }])
  })

  it('取消点赞收回 1, 不设下限; 没有可抵消的「被点赞」时记一行「被取消点赞」', async () => {
    await reverseCredit(tx, 7, 'like_received')

    expect(db.user.updateFirst.mock.calls).toEqual([
      [{ where: { id: 7 }, data: { moemoepoint: { increment: -1 } } }]
    ])
    expectLedger([{ user_id: 7, delta: -1, reason: 'like_revoked' }])
    expect(db.point_ledger.deleteFirst).not.toHaveBeenCalled()
  })

  it('发布 Galgame: 奖励与当日图片计数是同一条 UPDATE', async () => {
    await creditGalgamePublish(tx, 7)

    expect(db.user.updateFirst.mock.calls).toEqual([
      [
        {
          where: { id: 7 },
          data: {
            daily_image_count: { increment: 1 },
            moemoepoint: { increment: 3 }
          }
        }
      ]
    ])
    expectLedger([{ user_id: 7, delta: 3, reason: 'galgame_publish' }])
  })
})

describe('取消点赞抵消近期的那行「被点赞」', () => {
  const NOW = new Date('2026-12-22T12:00:00.000Z')

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const latestCredit = (ageMs: number) =>
    db.point_ledger.first.mockResolvedValue({
      id: 31,
      created: new Date(NOW.getTime() - ageMs)
    })

  it('在时间窗内: 余额照扣, 删掉那一行, 不记「被取消点赞」', async () => {
    latestCredit(LIKE_OFFSET_WINDOW_MS - 1)

    await reverseCredit(tx, 7, 'like_received')

    expect(db.user.updateFirst.mock.calls).toEqual([
      [{ where: { id: 7 }, data: { moemoepoint: { increment: -1 } } }]
    ])
    // delta 在条件里: 只有与这次收回等值的行抵得掉, 否则余额与流水之和对不上
    expect(db.point_ledger.first.mock.calls).toEqual([
      [
        {
          where: { user_id: 7, reason: 'like_received', delta: 1 },
          orderBy: [{ id: 'desc' }],
          select: { id: true, created: true }
        }
      ]
    ])
    expect(db.point_ledger.deleteFirst.mock.calls).toEqual([
      [{ where: { id: 31 } }]
    ])
    expect(db.point_ledger.createAndCount).not.toHaveBeenCalled()
  })

  it('刚好到时间窗的边界: 不抵消, 照常记一行', async () => {
    latestCredit(LIKE_OFFSET_WINDOW_MS)

    await reverseCredit(tx, 7, 'like_received')

    expect(db.point_ledger.deleteFirst).not.toHaveBeenCalled()
    expectLedger([{ user_id: 7, delta: -1, reason: 'like_revoked' }])
  })

  // 余额语句拿着作者的 user 行锁: 先找后扣的话, 两个并发的取消会选中同一行
  it('余额语句完成之后才去找那一行; 删完之前不返回', async () => {
    latestCredit(0)
    const balance = deferred<{ moemoepoint: number }>()
    const removal = deferred<{ id: number }>()
    db.user.updateFirst.mockReturnValue(balance.promise)
    db.point_ledger.deleteFirst.mockReturnValue(removal.promise)

    const writer = track(reverseCredit(tx, 7, 'like_received'))
    await drain()
    expect(db.user.updateFirst).toHaveBeenCalledTimes(1)
    expect(db.point_ledger.first).not.toHaveBeenCalled()

    balance.resolve({ moemoepoint: 0 })
    await drain()
    expect(db.point_ledger.deleteFirst).toHaveBeenCalledTimes(1)
    expect(writer.state.settled).toBe(false)

    removal.resolve({ id: 31 })
    await writer.done
  })

  it('那一行已经不在: 抛错 (整个事务回滚), 不当成抵消过', async () => {
    latestCredit(0)
    db.point_ledger.deleteFirst.mockResolvedValue(null)

    await expect(reverseCredit(tx, 7, 'like_received')).rejects.toBeInstanceOf(
      KunRowMissingError
    )
    expect(db.point_ledger.createAndCount).not.toHaveBeenCalled()
  })
})

describe('有守卫的领取与扣费 (平铺 WHERE 的条件更新)', () => {
  it('签到: 按规则表的区间取数, 标记与加分同一条语句', async () => {
    randomMock.mockReturnValue(5)

    await expect(claimCheckIn(tx, 7)).resolves.toEqual({
      claimed: true,
      amount: 5
    })
    expect(randomMock).toHaveBeenCalledWith(2, 7)
    expect(db.user.updateAndCount.mock.calls).toEqual([
      [
        {
          where: { id: 7, daily_check_in: 0 },
          data: {
            moemoepoint: { increment: 5 },
            daily_check_in: 1
          }
        }
      ]
    ])
    expectLedger([{ user_id: 7, delta: 5, reason: 'check_in' }])
  })

  it('签到: 今天已领过 (count 0) 时 claimed 为 false, 不记流水', async () => {
    randomMock.mockReturnValue(5)
    db.user.updateAndCount.mockResolvedValue(0)

    expect((await claimCheckIn(tx, 7)).claimed).toBe(false)
    expect(db.point_ledger.createAndCount).not.toHaveBeenCalled()
  })

  it('改名: 余额守卫用门槛, name 守卫防重复扣, 改名与扣费同一条语句', async () => {
    await expect(spendOnRename(tx, 7, 'kun')).resolves.toBe(true)

    expect(db.user.updateAndCount.mock.calls).toEqual([
      [
        {
          where: { id: 7, moemoepoint: { gte: 30 }, name: { not: 'kun' } },
          data: { name: 'kun', moemoepoint: { increment: -30 } }
        }
      ]
    ])
    expectLedger([{ user_id: 7, delta: -30, reason: 'rename' }])
  })

  it('私聊: 守卫用门槛 20, 扣价格 10', async () => {
    await expect(spendOnConversation(tx, 7)).resolves.toBe(true)

    expect(db.user.updateAndCount.mock.calls).toEqual([
      [
        {
          where: { id: 7, moemoepoint: { gte: 20 } },
          data: { moemoepoint: { decrement: 10 } }
        }
      ]
    ])
    expectLedger([{ user_id: 7, delta: -10, reason: 'conversation' }])
  })

  it.each([
    ['改名', () => spendOnRename(tx, 7, 'kun')],
    ['私聊', () => spendOnConversation(tx, 7)],
    ['商店', () => spendOnShopOrder(tx, 7, 6)]
  ])('%s: 守卫落空 (count 0) 返回 false, 不记流水', async (_name, spend) => {
    db.user.updateAndCount.mockResolvedValue(0)

    await expect(spend()).resolves.toBe(false)
    expect(db.user.updateAndCount).toHaveBeenCalledTimes(1)
    expect(db.point_ledger.createAndCount).not.toHaveBeenCalled()
  })
})

describe('商店扣费', () => {
  it('守卫就是价格: 余额够付才扣, 流水记 shop_purchase −价格', async () => {
    await expect(spendOnShopOrder(tx, 7, 37)).resolves.toBe(true)

    expect(db.user.updateAndCount.mock.calls).toEqual([
      [
        {
          where: { id: 7, moemoepoint: { gte: 37 } },
          data: { moemoepoint: { decrement: 37 } }
        }
      ]
    ])
    expectLedger([{ user_id: 7, delta: -37, reason: 'shop_purchase' }])
  })

  it.each([0, -1, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1])(
    '价格 %s 不是正的安全整数: 抛错, 一条语句都不发',
    async (price) => {
      await expect(spendOnShopOrder(tx, 7, price)).rejects.toThrow('正整数')
      expectNoStatements()
    }
  )
})

describe('后台调分', () => {
  it('按差值写, 返回写后的余额', async () => {
    db.user.updateFirst.mockResolvedValue({ moemoepoint: -4 })

    await expect(adjustPoints(tx, 7, -24)).resolves.toBe(-4)
    expect(db.user.updateFirst.mock.calls).toEqual([
      [
        {
          where: { id: 7 },
          data: { moemoepoint: { increment: -24 } },
          select: { moemoepoint: true }
        }
      ]
    ])
    expectLedger([{ user_id: 7, delta: -24, reason: 'admin_adjust' }])
  })

  it('差值为 0: 余额没变, 不记流水', async () => {
    db.user.updateFirst.mockResolvedValue({ moemoepoint: 12 })

    await expect(adjustPoints(tx, 7, 0)).resolves.toBe(12)
    expect(db.point_ledger.createAndCount).not.toHaveBeenCalled()
  })
})

describe('收回奖励', () => {
  it('按作者合并、升序扣回, 不另外加锁, 流水在全部扣回之后一次写入, 返回被收回的作者', async () => {
    await expect(
      revokeCredits(tx, 'resource_publish', [9, 7, 7])
    ).resolves.toEqual([7, 9])
    expect(db.user.updateFirst.mock.calls).toEqual([
      [{ where: { id: 7 }, data: { moemoepoint: { increment: -6 } } }],
      [{ where: { id: 9 }, data: { moemoepoint: { increment: -3 } } }]
    ])
    expectLedger([
      { user_id: 7, delta: -6, reason: 'resource_publish_revoked' },
      { user_id: 9, delta: -3, reason: 'resource_publish_revoked' }
    ])
    expect(db.execute).not.toHaveBeenCalled()
  })

  it('没有作者时不写', async () => {
    await expect(revokeCredits(tx, 'resource_publish', [])).resolves.toEqual([])
    expectNoStatements()
  })
})

// 每个导出的写者各一项 (satisfies 让漏登记的写者编译不过, 下面第一条再在运行期核一次),
// balance 是它的余额语句用的方法
const WRITERS = {
  creditPoints: {
    run: (client: KunTx) => creditPoints(client, 7, 'like_received'),
    balance: 'updateFirst'
  },
  reverseCredit: {
    run: (client: KunTx) => reverseCredit(client, 7, 'like_received'),
    balance: 'updateFirst'
  },
  creditGalgamePublish: {
    run: (client: KunTx) => creditGalgamePublish(client, 7),
    balance: 'updateFirst'
  },
  claimCheckIn: {
    run: (client: KunTx) => claimCheckIn(client, 7),
    balance: 'updateAndCount'
  },
  spendOnRename: {
    run: (client: KunTx) => spendOnRename(client, 7, 'kun'),
    balance: 'updateAndCount'
  },
  spendOnConversation: {
    run: (client: KunTx) => spendOnConversation(client, 7),
    balance: 'updateAndCount'
  },
  spendOnShopOrder: {
    run: (client: KunTx) => spendOnShopOrder(client, 7, 6),
    balance: 'updateAndCount'
  },
  adjustPoints: {
    run: (client: KunTx) => adjustPoints(client, 7, -24),
    balance: 'updateFirst'
  },
  revokeCredits: {
    run: (client: KunTx) => revokeCredits(client, 'resource_publish', [7]),
    balance: 'updateFirst'
  }
} as const satisfies Record<
  keyof typeof account,
  {
    run: (client: KunTx) => Promise<unknown>
    balance: 'updateFirst' | 'updateAndCount'
  }
>

const writerCases = Object.entries(WRITERS)

describe('每个写者', () => {
  it('导出的函数都登记在 WRITERS 里', () => {
    expect(
      Object.entries(account)
        .filter(([, value]) => typeof value === 'function')
        .map(([name]) => name)
        .sort()
    ).toEqual(Object.keys(WRITERS).sort())
  })

  // 顶层 prisma 每条语句各自自动提交: 余额改了而流水没写上时 moemoepoint = SUM(delta) 就对不上
  it.each(writerCases)(
    '%s: 收到顶层 prisma 时在发出任何语句之前抛错',
    async (_name, { run }) => {
      randomMock.mockReturnValue(5)

      await expect(run(kunPrismaDouble(db))).rejects.toThrow('事务客户端')
      expectNoStatements()
      expect(randomMock).not.toHaveBeenCalled()
    }
  )
})

// mock 掉的 prisma 立即 resolve, 漏写 await 的写法 (查询根本没等、甚至在提交之后才发) 照样
// 全绿。这里让语句挂起, 写者在它完成之前不得返回
const deferred = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

// 一轮宏任务: 排在它前面的微任务 (已 resolve 的 mock 之后的续体) 全部跑完
const drain = () => new Promise((resolve) => setTimeout(resolve, 0))

const track = (promise: Promise<unknown>) => {
  const state = { settled: false }
  const done = promise.finally(() => {
    state.settled = true
  })
  return { state, done }
}

describe('每条语句都被 await', () => {
  it.each(writerCases)('%s: 流水写完之前不返回', async (_name, { run }) => {
    randomMock.mockReturnValue(5)
    const ledger = deferred<number>()
    db.point_ledger.createAndCount.mockReturnValue(ledger.promise)

    const writer = track(run(tx))
    await drain()
    expect(db.point_ledger.createAndCount).toHaveBeenCalledTimes(1)
    expect(writer.state.settled).toBe(false)

    ledger.resolve(1)
    await writer.done
    expect(writer.state.settled).toBe(true)
  })

  it.each(writerCases)(
    '%s: 余额语句完成之前不写流水、不返回',
    async (_name, { run, balance }) => {
      randomMock.mockReturnValue(5)
      const statement = deferred<number | { moemoepoint: number }>()
      db.user[balance].mockReturnValue(statement.promise)

      const writer = track(run(tx))
      await drain()
      expect(db.user[balance]).toHaveBeenCalledTimes(1)
      expect(db.point_ledger.createAndCount).not.toHaveBeenCalled()
      expect(writer.state.settled).toBe(false)

      statement.resolve(balance === 'updateAndCount' ? 1 : { moemoepoint: 0 })
      await writer.done
      expect(db.point_ledger.createAndCount).toHaveBeenCalledTimes(1)
    }
  )
})
