import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RecordedStatement } from '~/prisma/__tests__/support/sqlRecorder'

// 读粉丝数 / 关注数的四个站点依赖的编译器输出, 不连库。
//
// user 上关注关系的两个反向字段按 user 视角命名: followed_by 是关注此用户的关系行 (粉丝),
// follows 是此用户关注别人的关系行; 响应里的 follower ← followed_by、following ← follows
// 因此是字面映射。字面映射成立的前提是两个名字各数的是它说的那个外键列, 这里从编译出来的
// 聚合子查询读出「字段名 → 分组的外键列」把这个前提钉住。站点上把两个数写反 (follower ←
// follows) 这里看不见, 那由各站点单测的值断言管, 两边都不要删。
//
// 为什么要让每个站点的查询真的编译一次: 写在 select 里的字段名只要与别的有效键并列, 不存在的
// 名字也过得了类型检查 (Prisma 的入参类型是从字面量推出来的, 整个对象里一个有效键都没有才
// 报错); 各站点的单测又 mock 掉了 prisma。写错的名字 (比如这两个字段改名之前的 follower /
// following) 要到运行时才被 PrismaClient 以 PrismaClientValidationError 拒绝, 在这里就是红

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

// 关系 _count 编译成对子表按外键列分组的聚合子查询, 别名带着 user 上的字段名:
//   SELECT "user_follow_relation"."following_id", COUNT(*) AS "_aggr_count_followed_by" …
const followCountColumns = (statements: RecordedStatement[]) =>
  Object.fromEntries(
    statements.flatMap(({ sql }) =>
      [
        ...sql
          .replace(/\s+/g, ' ')
          .matchAll(
            /SELECT (?:"[^"]+"\.)?"user_follow_relation"\."(\w+)", COUNT\(\*\) AS "_aggr_count_(\w+)"/g
          )
      ].map(([, column, field]) => [field, column])
    )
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
  // 两个列表各带一次总数查询, 它要有一行结果
  recorder.reply(/^SELECT COUNT\(\*\)/, { rows: [{ _count$_all: 0n }] })
})

describe('粉丝数按 following_id 数, 关注数按 follower_id 数', () => {
  it.each(sites)('$site', async ({ run, counts }) => {
    await run()

    expect(followCountColumns(recorder.take())).toEqual(counts)
  })
})
