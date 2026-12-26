import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  verifyHeaderCookieMock,
  countMock,
  groupByMock,
  aggregateMock,
  queryMock,
  readHealthMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  countMock: vi.fn(),
  groupByMock: vi.fn(),
  aggregateMock: vi.fn(),
  queryMock: vi.fn(),
  readHealthMock: vi.fn()
}))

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

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    moderation_task: {
      count: countMock,
      groupBy: groupByMock,
      aggregate: aggregateMock
    },
    query: queryMock
  })
)

vi.mock('~/server/moderation/health', () => ({
  readModerationHealth: readHealthMock
}))

import { GET } from '~/app/api/admin/moderation/stats/route'

const request = new Request('http://localhost/api/admin/moderation/stats', {
  headers: { cookie: 'kun-touchgal-token=token' }
}) as unknown as Parameters<typeof GET>[0]

const health = {
  at: 1,
  lanes: {
    text: {
      state: 'open',
      reason: 'misconfigured',
      since: 1,
      openUntil: 2,
      opens: 1,
      lastError: 'status 401'
    },
    avatar: {
      state: 'closed',
      reason: null,
      since: null,
      openUntil: null,
      opens: 0,
      lastError: ''
    }
  }
}

const oldest = new Date('2026-11-20T08:00:00.000Z')

describe('GET /admin/moderation/stats', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 4 })
    // 今日送审 12 条; 没有失败类别的转人工任务里有 2 条带着 AI 的裁决
    countMock.mockImplementation(
      async ({ where }: { where: { status?: string } }) =>
        where.status === 'manual' ? 2 : 12
    )
    groupByMock.mockImplementation(async ({ by }: { by: string[] }) =>
      by[0] === 'status'
        ? [
            { status: 'approved', total: 9 },
            { status: 'manual', total: 3 }
          ]
        : [
            { failure_kind: 'unavailable', total: 2 },
            { failure_kind: '', total: 5 }
          ]
    )
    aggregateMock.mockResolvedValue({ tokensIn: 100, tokensOut: 20 })
    queryMock.mockResolvedValue([{ created: oldest }])
    readHealthMock.mockResolvedValue(health)
  })

  it('带上车道状态、最早一条待审核任务的时间与转人工的原因分布', async () => {
    const response = await GET(request, { params: Promise.resolve({}) })

    expect(await response.json()).toEqual({
      todayTotal: 12,
      statusCounts: { approved: 9, manual: 3 },
      tokensIn: 100,
      tokensOut: 20,
      worker: health,
      oldestPendingAt: oldest.toISOString(),
      manualKindCounts: { unavailable: 2 },
      // 没有失败类别的 5 条: 2 条有裁决 (AI 拿不准), 其余是引入失败类别之前转人工的
      manualUnsureCount: 2,
      manualUnclassifiedCount: 3
    })
  })

  // 日界线曾经取进程的时区 (setHours): 主机不在 UTC+8 时「今日送审」数的是另一个今天
  it.each(['UTC', 'America/Los_Angeles', 'Asia/Shanghai'])(
    '今日送审从站点日 (UTC+8) 的 0 点算起, 进程时区是 %s 也一样',
    async (timezone) => {
      vi.stubEnv('TZ', timezone)
      vi.useFakeTimers({ toFake: ['Date'] })
      // 北京时间 11-14 00:30
      vi.setSystemTime(new Date('2026-11-13T16:30:00.000Z'))
      try {
        await GET(request, { params: Promise.resolve({}) })
      } finally {
        vi.useRealTimers()
        vi.unstubAllEnvs()
      }

      expect(countMock).toHaveBeenCalledWith({
        where: { created: { gte: new Date('2026-11-13T16:00:00.000Z') } }
      })
    }
  )

  // 挂着的任务不能被 30 天窗口截掉: 积压最久的恰恰是最该被看到的
  it('积压与转人工的统计不限时间窗口, 只按状态取', async () => {
    await GET(request, { params: Promise.resolve({}) })

    // 状态是 SQL 文本里的字面量, 没有绑定参数: 绑定的话, 同一条连接上执行几次之后库换成
    // 通用计划, 这一条会扫完整张表
    expect(queryMock).toHaveBeenCalledTimes(1)
    const [{ sql, values }] = queryMock.mock.calls[0]
    expect(sql.replace(/\s+/g, ' ').trim()).toBe(
      "SELECT min(created) AS created FROM moderation_task WHERE status = 'pending'"
    )
    expect(values).toEqual([])
    expect(groupByMock).toHaveBeenCalledWith({
      by: ['failure_kind'],
      where: { status: 'manual' },
      aggregate: { total: { count: true } }
    })
    expect(countMock).toHaveBeenCalledWith({
      where: {
        status: 'manual',
        failure_kind: '',
        verdict: { not: null }
      }
    })
  })

  it('worker 没有上报、队列为空时都是 null', async () => {
    readHealthMock.mockResolvedValue(null)
    aggregateMock.mockResolvedValue({ tokensIn: null, tokensOut: null })
    queryMock.mockResolvedValue([{ created: null }])

    const response = await GET(request, { params: Promise.resolve({}) })

    expect(await response.json()).toMatchObject({
      worker: null,
      oldestPendingAt: null,
      tokensIn: 0,
      tokensOut: 0
    })
  })

  it('没有任何转人工任务时两个计数都是 0', async () => {
    groupByMock.mockResolvedValue([])
    countMock.mockResolvedValue(0)

    const response = await GET(request, { params: Promise.resolve({}) })

    expect(await response.json()).toMatchObject({
      manualKindCounts: {},
      manualUnsureCount: 0,
      manualUnclassifiedCount: 0
    })
  })
})
