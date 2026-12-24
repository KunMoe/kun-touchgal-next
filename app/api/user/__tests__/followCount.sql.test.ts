import { beforeEach, describe, expect, it, vi } from 'vitest'
import { relationCounts } from '~/prisma/__tests__/support/sqlShape'
import type { RecordedStatement } from '~/prisma/__tests__/support/sqlRecorder'

// 读粉丝数 / 关注数的四个站点依赖的编译器输出, 不连库。
//
// user 上关注关系的两个反向字段按 user 视角命名: followed_by 是关注此用户的关系行 (粉丝),
// follows 是此用户关注别人的关系行; 响应里的 follower ← followed_by、following ← follows
// 因此是字面映射。字面映射成立的前提是两个名字各数的是它说的那个外键列, 这里从编译出来的
// 计数子查询读出「字段名 → 对上这个用户的外键列」把这个前提钉住。站点上把两个数写反 (follower ←
// follows) 这里看不见, 那由各站点单测的值断言管, 两边都不要删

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

import { GET as getFollowerRoute } from '~/app/api/user/follow/follower/route'
import { GET as getFollowingRoute } from '~/app/api/user/follow/following/route'
import { GET as getFloatingRoute } from '~/app/api/user/profile/floating/route'
import { getUserProfile } from '~/app/api/user/status/info/service'

const USER_ID = 7
const viewer = { uid: 42, role: 1 }

const request = (query: string) =>
  new Request(`http://localhost/?${query}`) as unknown as Parameters<
    typeof getFollowerRoute
  >[0]

const followCountColumns = (statements: RecordedStatement[]) =>
  Object.fromEntries(
    relationCounts(statements)
      .filter(({ table }) => table === 'user_follow_relation')
      .map(({ field, foreignKey }) => [field, foreignKey])
  )

// 粉丝 = 以此用户为被关注方 (following_id) 的关系行; 关注 = 以此用户为关注方 (follower_id) 的
const fans = { followed_by: 'following_id' }
const fansAndFollows = { ...fans, follows: 'follower_id' }

const sites = [
  {
    site: '粉丝列表 GET /api/user/follow/follower',
    run: () => getFollowerRoute(request(`uid=${USER_ID}&page=1&limit=10`)),
    counts: fansAndFollows
  },
  {
    site: '关注列表 GET /api/user/follow/following',
    run: () => getFollowingRoute(request(`uid=${USER_ID}&page=1&limit=10`)),
    counts: fansAndFollows
  },
  {
    site: '悬浮卡 GET /api/user/profile/floating',
    run: () => getFloatingRoute(request(`uid=${USER_ID}`)),
    counts: fans
  },
  {
    site: '个人资料 getUserProfile',
    run: () => getUserProfile({ id: USER_ID }, viewer),
    counts: fansAndFollows
  }
]

beforeEach(() => {
  recorder.reset()
  verifyHeaderCookieMock.mockResolvedValue(viewer)
})

describe('粉丝数按 following_id 数, 关注数按 follower_id 数', () => {
  it.each(sites)('$site', async ({ run, counts }) => {
    await run()

    expect(followCountColumns(recorder.take())).toEqual(counts)
  })
})
