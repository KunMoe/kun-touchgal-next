import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dataStatements } from '~/prisma/__tests__/support/sqlShape'

// 标已读依赖的编译器输出, 不连库。承重的是三件事: 清零是一条自动提交的语句 (不开事务、
// 不加显式锁, 与发送事务末尾的递增只在这一行的行锁上排队)、SET 里只有读者自己那一列、
// 影响行数就是 count (0 行回「会话不存在」)。SET 的是常量, WHERE 里的列没有路径会改写,
// 库拿到行锁之后重新求值与否结果都一样, 所以这里不钉 WHERE 的形状

const { recorder, verifyHeaderCookieMock } = await vi.hoisted(async () => ({
  recorder: (
    await import('~/prisma/__tests__/support/sqlRecorder')
  ).createSqlRecorder(),
  verifyHeaderCookieMock: vi.fn()
}))

vi.mock('~/prisma/index', () => recorder.module)

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/app/api/message/unread/service', () => ({
  getUnreadMessageStatus: vi.fn().mockResolvedValue({})
}))

vi.mock('~/server/message/unread/cache', () => ({
  invalidateUnread: vi.fn()
}))

import { PUT } from '~/app/api/message/conversation/[id]/read/route'

const UID = 7
const now = new Date('2026-12-10T00:00:00.000Z')
const params = Promise.resolve({ id: '1' })

beforeEach(() => {
  recorder.reset()
  verifyHeaderCookieMock.mockResolvedValue({ uid: UID })
  recorder.reply(/FROM "public"\."user_conversation" WHERE/, {
    rows: [
      {
        id: 1,
        user_a_id: 3,
        user_b_id: UID,
        last_message_id: null,
        last_message_time: now,
        user_a_unread_count: 0,
        user_b_unread_count: 2,
        created: now,
        updated: now
      }
    ]
  })
})

describe('PUT /api/message/conversation/[id]/read 发出的 SQL', () => {
  it('不开事务: 一次读取加一条 UPDATE, SET 里只有读者自己那一列', async () => {
    await PUT({} as never, { params })

    const statements = recorder.take()
    expect(statements.every(({ inTransaction }) => !inTransaction)).toBe(true)
    const data = dataStatements(statements)
    expect(data.map(({ sql }) => sql.split(' ')[0])).toEqual([
      'SELECT',
      'UPDATE'
    ])
    const set = data[1].sql.match(
      /^UPDATE "public"\."user_conversation" SET (.+?) WHERE /
    )?.[1]
    expect(set?.split(', ').map((column) => column.split(' = ')[0])).toEqual([
      '"user_b_unread_count"',
      '"updated"'
    ])
  })

  it('UPDATE 影响 0 行时回「会话不存在」', async () => {
    recorder.reply(/^UPDATE "public"\."user_conversation"/, { rowCount: 0 })

    const res = await PUT({} as never, { params })

    await expect(res.json()).resolves.toBe('会话不存在')
  })
})
