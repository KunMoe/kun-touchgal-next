import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pgErrors } from '~/prisma/__tests__/support/pgErrorFixtures'
import { insertedRows } from '~/prisma/__tests__/support/sqlInsert'
import {
  dataStatements,
  expectFlatConditionalUpdate,
  expectLowerEquals,
  expectSameClientTransaction
} from '~/prisma/__tests__/support/sqlShape'

// 改名依赖的编译器输出与错误映射 (路由里那段注释的可执行版本), 不连库。扣费与它的流水
// 在同一个事务里: 查重在事务之前, 扣费的 UPDATE 与流水的 INSERT 在同一条连接的 BEGIN / COMMIT 之间

const { recorder, parsePostMock, verifyHeaderCookieMock } = await vi.hoisted(
  async () => ({
    recorder: (
      await import('~/prisma/__tests__/support/sqlRecorder')
    ).createSqlRecorder(),
    parsePostMock: vi.fn(),
    verifyHeaderCookieMock: vi.fn()
  })
)

vi.mock('~/prisma/index', () => recorder.module)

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

vi.mock('~/server/auth/sessionCache', () => ({
  invalidateUserSession: vi.fn()
}))

import { POST } from '~/app/api/user/setting/username/route'

const mockRequest = new Request('http://localhost') as unknown as Parameters<
  typeof POST
>[0]

beforeEach(() => {
  recorder.reset()
  parsePostMock.mockResolvedValue({ username: 'k_n%' })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 42, name: 'OldName' })
})

describe('POST /api/user/setting/username 发出的 SQL', () => {
  it('查重按 lower() 匹配、输入原样绑定; 扣费与改名是一条平铺 WHERE 的 UPDATE, 流水与它同一个事务', async () => {
    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toEqual({})

    const statements = recorder.take()
    // 查重、扣费与改名、流水各一条
    expect(dataStatements(statements)).toHaveLength(3)
    const precheck = expectLowerEquals(statements, {
      column: 'name',
      bound: 'k_n%'
    })
    // 自助改名排除自己: 只改自己名字的大小写不算被占用 (#62)
    expect(precheck.values).toContain(42)
    const update = expectFlatConditionalUpdate(statements, {
      table: 'user',
      guards: ['id', 'moemoepoint', 'name']
    })
    expect(update.values).toContain('k_n%')
    // 查重在事务之前, 走自动提交通道
    expect(precheck.clientId).toBe(0)
    const body = expectSameClientTransaction(statements, [
      /^UPDATE "public"\."user"/,
      /^INSERT INTO "public"\."point_ledger"/
    ])
    expect(body).toHaveLength(2)
    expect(insertedRows(body[1])).toEqual([
      { user_id: 42, delta: -30, reason: 'rename', created: expect.any(String) }
    ])
  })

  it('库报告 UPDATE 影响 0 行时报余额不足', async () => {
    recorder.reply(/^UPDATE "public"\."user"/, { rowCount: 0 })

    const res = await POST(mockRequest)

    await expect(res.json()).resolves.toBe(
      '更改用户名最少需要 30 萌萌点, 您的萌萌点不足'
    )
    // 没扣到就不记流水, 事务回滚
    const sent = recorder.take().map(({ sql }) => sql.split(' ')[0])
    expect(sent).toContain('ROLLBACK')
    expect(sent).not.toContain('INSERT')
    expect(sent).not.toContain('COMMIT')
  })

  // 撞上之后事务已经中止, 回调里接不住: adapter 把 23505 映射成 P2002, 由 kunTx 的 violations
  // 翻成同名文案
  it('UPDATE 撞上用户名的唯一索引: 驱动的 23505 被认作同名, 不外抛, 不记流水', async () => {
    recorder.reply(/^UPDATE "public"\."user"/, {
      error: pgErrors.uniqueViolation
    })

    const res = await POST(mockRequest)

    await expect(res.json()).resolves.toBe('您的用户名已经有人注册了, 请修改')
    const sent = recorder.take().map(({ sql }) => sql.split(' ')[0])
    expect(sent).toContain('ROLLBACK')
    expect(sent).not.toContain('INSERT')
    expect(sent).not.toContain('COMMIT')
  })
})
