import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '~/prisma/generated/prisma/client'
import {
  answerLowerLookup,
  parseLowerLookup
} from '~/server/identity/__tests__/support/lowerLookup'

const {
  parsePostMock,
  verifyHeaderCookieMock,
  queryRawMock,
  updateMock,
  updateManyMock,
  ledgerCreateManyMock,
  transactionMock,
  kunLogMock,
  invalidateUserSessionMock
} = vi.hoisted(() => ({
  parsePostMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  queryRawMock: vi.fn(),
  updateMock: vi.fn(),
  updateManyMock: vi.fn(),
  ledgerCreateManyMock: vi.fn(),
  transactionMock: vi.fn(),
  kunLogMock: vi.fn(),
  invalidateUserSessionMock: vi.fn()
}))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParsePostBody: parsePostMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/lib/log.server', () => ({ kunLog: kunLogMock }))

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: invalidateUserSessionMock
}))

// 扣费与它的流水在同一个事务里: 写者只拿到事务客户端 (没有 $connect); 事务之前的查重
// 走顶层客户端的 $queryRaw
const tx = {
  user: {
    update: updateMock,
    updateMany: updateManyMock
  },
  point_ledger: { createMany: ledgerCreateManyMock }
}

vi.mock('~/prisma/index', () => ({
  prisma: {
    $queryRaw: queryRawMock,
    $transaction: transactionMock
  }
}))

import { POST } from '~/app/api/user/setting/username/route'

const mockRequest = new Request('http://localhost') as unknown as Parameters<
  typeof POST
>[0]

beforeEach(() => {
  vi.clearAllMocks()
  parsePostMock.mockResolvedValue({ username: 'Kun' })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 42, name: 'OldName' })
  // server/identity/lookup.ts 的查重: 没有命中的行
  queryRawMock.mockResolvedValue([])
  updateManyMock.mockResolvedValue({ count: 1 })
  ledgerCreateManyMock.mockResolvedValue({ count: 1 })
  transactionMock.mockImplementation(
    async (callback: (client: typeof tx) => unknown) => callback(tx)
  )
  invalidateUserSessionMock.mockResolvedValue(undefined)
})

describe('POST /api/user/setting/username', () => {
  it('charges through a conditional updateMany guarded by moemoepoint', async () => {
    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toEqual({})

    // 守卫必须落在 WHERE 里: 退回读余额 + 应用层 if + 无条件 update 就是读后写竞态,
    // 并发改名会把余额扣成负数. name 守卫同样不能只留在应用层 —— 它兜的是
    // payload.name 陈旧时的重复扣分
    expect(updateMock).not.toHaveBeenCalled()
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: 42, moemoepoint: { gte: 30 }, name: { not: 'Kun' } },
      data: { name: 'Kun', moemoepoint: { increment: -30 } }
    })
    // 扣到的那一份在同一个事务里记一行流水
    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(ledgerCreateManyMock.mock.calls).toEqual([
      [{ data: [{ user_id: 42, delta: -30, reason: 'rename' }] }]
    ])
    expect(invalidateUserSessionMock).toHaveBeenCalledWith(42)
  })

  it('余额不足 (count 0) 时回门槛文案, 不记流水', async () => {
    updateManyMock.mockResolvedValue({ count: 0 })

    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toBe(
      '更改用户名最少需要 30 萌萌点, 您的萌萌点不足'
    )

    expect(ledgerCreateManyMock).not.toHaveBeenCalled()
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
  })

  // 原子性由 Postgres 提供, mock 证不了: 真实并发实测见
  // docs/tasks/username-rename-charge-cas.md. 这里只能证明路由把 count 当作唯一
  // 裁决依据 —— 输给 CAS 的请求一律不当作改名成功, 也不重复失效缓存
  it('renames only the caller whose conditional update matched a row', async () => {
    let balance = 30
    updateManyMock.mockImplementation(async () => {
      if (balance < 30) {
        return { count: 0 }
      }
      balance -= 30
      return { count: 1 }
    })

    const responses = await Promise.all(
      Array.from({ length: 8 }, () => POST(mockRequest))
    )
    const bodies = await Promise.all(responses.map((res) => res.json()))

    expect(bodies.filter((body) => typeof body !== 'string')).toEqual([{}])
    expect(
      bodies.filter(
        (body) => body === '更改用户名最少需要 30 萌萌点, 您的萌萌点不足'
      )
    ).toHaveLength(7)
    // 只有胜出者记了一行流水
    expect(ledgerCreateManyMock.mock.calls).toEqual([
      [{ data: [{ user_id: 42, delta: -30, reason: 'rename' }] }]
    ])
    expect(invalidateUserSessionMock).toHaveBeenCalledTimes(1)
  })

  // 撞唯一索引之后事务已经中止, 回调里接不住: P2002 从 $transaction 抛出, 由 kunTx 的
  // violations 翻成与预检同一句文案
  it('rejects a name taken between the lookup and the update', async () => {
    updateManyMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test'
      })
    )

    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toBe('您的用户名已经有人注册了, 请修改')

    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(ledgerCreateManyMock).not.toHaveBeenCalled()
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
  })

  // 违例表只列 P2002: 别的违例不被翻成「名字已被注册」, 交给 kunRoute 的通用兜底
  it('P2003 不被认作名字冲突', async () => {
    updateManyMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Foreign key failed', {
        code: 'P2003',
        clientVersion: 'test'
      })
    )

    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toBe(
      '相关内容不存在或已被删除, 请刷新页面后重试'
    )
    expect(kunLogMock).toHaveBeenCalledWith(
      'route.violation',
      expect.objectContaining({ code: 'P2003' })
    )
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
  })

  it('does not swallow unrelated prisma errors', async () => {
    updateManyMock.mockRejectedValue(new Error('connection lost'))

    await expect(POST(mockRequest)).rejects.toThrow('connection lost')
    expect(ledgerCreateManyMock).not.toHaveBeenCalled()
  })

  it('rejects a taken name without touching the balance', async () => {
    queryRawMock.mockResolvedValue([{ id: 7 }])

    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toBe('您的用户名已经有人注册了, 请修改')

    expect(updateManyMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
  })

  // 预检不排除自身时, 命中的是调用者本人那一行, 只改大小写的改名恒被判成
  // 「已经有人注册」, 永远做不成. 这里模拟库里除了自己没有别的同名用户
  it('lets a user change the case of their own name', async () => {
    parsePostMock.mockResolvedValue({ username: 'KUN' })
    verifyHeaderCookieMock.mockResolvedValue({ uid: 42, name: 'Kun' })
    queryRawMock.mockImplementation(async (query: unknown) =>
      answerLowerLookup([{ id: 42, name: 'Kun', email: 'kun@qq.com' }], query)
    )

    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toEqual({})

    expect(
      queryRawMock.mock.calls.map(([query]) => parseLowerLookup(query))
    ).toEqual([{ column: 'name', value: 'KUN', exceptUid: 42 }])
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: 42, moemoepoint: { gte: 30 }, name: { not: 'KUN' } },
      data: { name: 'KUN', moemoepoint: { increment: -30 } }
    })
  })

  // 排除自身后就没人再挡「名字根本没变」的提交了, 不在扣费前拦住会白扣 30 萌萌点
  it('rejects an unchanged name before charging', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 42, name: 'Kun' })

    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toBe('新用户名与当前用户名相同')

    expect(queryRawMock).not.toHaveBeenCalled()
    expect(updateManyMock).not.toHaveBeenCalled()
    expect(invalidateUserSessionMock).not.toHaveBeenCalled()
  })
})
