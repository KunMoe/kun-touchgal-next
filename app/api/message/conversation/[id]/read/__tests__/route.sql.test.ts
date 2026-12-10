import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  dataStatements,
  expectFlatConditionalUpdate
} from '~/prisma/__tests__/support/sqlShape'

// 标已读依赖的编译器输出, 不连库: 清零是一条自动提交的 UPDATE, 端点守卫平铺在它自己的
// WHERE 里。与发送事务末尾的递增在这一行的行锁上串行, 后到者拿到锁后由库重新求值这个
// WHERE (平铺 WHERE 的重新求值由签到的真库用例钉着)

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
  it('不开事务: 一次读取加一条平铺 WHERE 的 UPDATE, 只清零读者自己那一列', async () => {
    await PUT({} as never, { params })

    const statements = recorder.take()
    expect(statements.every(({ inTransaction }) => !inTransaction)).toBe(true)
    expect(
      dataStatements(statements).map(({ sql }) => sql.split(' ')[0])
    ).toEqual(['SELECT', 'UPDATE'])
    const update = expectFlatConditionalUpdate(statements, {
      table: 'user_conversation',
      guards: ['id', 'user_b_id']
    })
    expect(update.sql).toMatch(/"user_b_unread_count" = \$\d+/)
    expect(update.sql).not.toMatch(/"user_a_unread_count"/)
  })

  it('UPDATE 影响 0 行时回「会话不存在」', async () => {
    recorder.reply(/^UPDATE "public"\."user_conversation"/, { rowCount: 0 })

    const res = await PUT({} as never, { params })

    await expect(res.json()).resolves.toBe('会话不存在')
  })
})
