import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFixtureFetch, loadUpstreamFixture } from './support/fixtureFetch'

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { DependencyFailure } from '~/lib/resilience/failure'
import {
  BANGUMI_TAG_POLICY,
  getBangumiSnapshot,
  toBangumiImportedTags
} from '~/server/integrations/bangumi'
import { integrationFailureMessage } from '~/server/integrations/core'

const respond = (body: unknown, status: number) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status }))
  )

beforeEach(() => {
  vi.stubEnv('KUN_BANGUMI_TOKEN', 'token')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('getBangumiSnapshot', () => {
  // D21-01: 原先任何非 2xx 都报「未找到」, 上游故障与被限流看不出来
  it.each([
    [500, 'transient', 'Bangumi API 请求失败'],
    [503, 'transient', 'Bangumi API 请求失败'],
    [429, 'rate_limited', 'Bangumi 请求过于频繁, 请稍后重试']
  ] as const)(
    '%i 不当「未找到」, 按范围 %s 报',
    async (status, scope, message) => {
      respond({ title: 'x' }, status)

      const error = await getBangumiSnapshot(1).catch((e: unknown) => e)

      expect(error).toBeInstanceOf(DependencyFailure)
      expect(error).toMatchObject({ dependency: 'bangumi', scope, status })
      expect(integrationFailureMessage(error)).toBe(message)
    }
  )

  it('首尾空白的令牌按去空白后的值发, 只有空白时当作没配', async () => {
    const { fetchImpl } = createFixtureFetch(['bangumi/subject-200763'])
    const fetchMock = vi.fn(fetchImpl)
    vi.stubGlobal('fetch', fetchMock)

    vi.stubEnv('KUN_BANGUMI_TOKEN', '  token  ')
    await getBangumiSnapshot(200763)
    vi.stubEnv('KUN_BANGUMI_TOKEN', '   ')
    await getBangumiSnapshot(200763)

    const headersOf = (index: number) =>
      fetchMock.mock.calls[index][1]?.headers as Record<string, string>
    expect(headersOf(0)).toMatchObject({ Authorization: 'Bearer token' })
    expect(headersOf(1)).not.toHaveProperty('Authorization')
  })

  // 站长 11-30 裁定不按热度过滤 (minCount 为 null); 要改只改 BANGUMI_TAG_POLICY 这一个常量
  it('热度阈值: 设了就只留 count 不低于它的标签, 脏词照样剔除', () => {
    const fixture = loadUpstreamFixture('bangumi/subject-7885')
    const tags = (fixture.body as { tags: { name: string; count: number }[] })
      .tags

    const imported = toBangumiImportedTags(tags, {
      ...BANGUMI_TAG_POLICY,
      minCount: 10
    })

    expect(imported).toEqual(
      tags
        .filter((tag) => tag.count >= 10)
        .map((tag) => tag.name)
        .filter((name) => !BANGUMI_TAG_POLICY.dirty.has(name))
    )
    expect(imported.length).toBeGreaterThan(0)
    expect(imported.length).toBeLessThan(tags.length)
    expect(toBangumiImportedTags(tags)).toHaveLength(
      tags.filter((tag) => !BANGUMI_TAG_POLICY.dirty.has(tag.name)).length
    )
  })

  it('infobox 里与开发商无关的键不管值长什么样都不影响抓取', async () => {
    respond(
      {
        name: 'n',
        infobox: [
          { key: '平台', value: null },
          { key: '开发', value: [{ v: 7 }, { k: '日', v: ' A、B ' }, 'x'] }
        ]
      },
      200
    )

    await expect(getBangumiSnapshot(1)).resolves.toMatchObject({
      name: 'n',
      nameCn: '',
      released: '',
      tags: [],
      developers: [{ name: 'A' }, { name: 'B' }]
    })
  })

  it('标签不是数组: 形状不符, 不静默当作没有标签', async () => {
    respond({ name: 'n', tags: 'galgame' }, 200)

    await expect(getBangumiSnapshot(1)).rejects.toMatchObject({
      dependency: 'bangumi',
      scope: 'request'
    })
  })
})
