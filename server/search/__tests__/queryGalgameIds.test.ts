import { beforeEach, describe, expect, it, vi } from 'vitest'

const { searchMock } = vi.hoisted(() => ({ searchMock: vi.fn() }))
vi.mock('~/lib/meilisearch', () => ({
  getMeiliClient: () => ({ index: () => ({ search: searchMock }) }),
  isMeiliEnabled: () => true
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import {
  queryGalgameIds,
  SEARCH_RANKING_SCORE_THRESHOLD
} from '~/server/search/query'

describe('queryGalgameIds', () => {
  beforeEach(() => {
    searchMock.mockReset()
  })

  // 索引只是召回层: 卡片与可见性由调用方回 PG 裁决, 这里不取文档的其他字段。
  // 把别的字段加回 attributesToRetrieve 就又多出一个不经 toGalgameCard 的卡片来源
  it('浏览态 (q 为空): 只回取 id, 不带阈值, 结果按命中顺序给出 { ids, total }', async () => {
    searchMock.mockResolvedValue({
      hits: [{ id: 7 }, { id: 3 }, { id: 9 }],
      totalHits: 50
    })

    const result = await queryGalgameIds({
      q: '',
      filter: "type = 'pc'",
      sort: ['created:desc', 'id:desc'],
      page: 2,
      hitsPerPage: 12
    })

    expect(result).toEqual({ ids: [7, 3, 9], total: 50 })
    expect(searchMock).toHaveBeenCalledExactlyOnceWith(
      '',
      {
        filter: "type = 'pc'",
        sort: ['created:desc', 'id:desc'],
        attributesToSearchOn: undefined,
        matchingStrategy: 'all',
        rankingScoreThreshold: undefined,
        page: 2,
        hitsPerPage: 12,
        attributesToRetrieve: ['id']
      },
      { signal: expect.any(AbortSignal) }
    )
  })

  // 总数就是这一次查询的 totalHits: compose.yaml 钉的引擎在有阈值时给的已是精确数, 不需要再发
  // 一条 hitsPerPage = maxTotalHits 的查询让它给全部候选打分
  it('有查询词: 带相关性阈值, 只发一条查询, 总数取它的 totalHits', async () => {
    searchMock.mockResolvedValue({
      hits: [{ id: 5 }, { id: 4 }],
      totalHits: 38
    })

    const result = await queryGalgameIds({
      q: 'atri',
      filter: "contentLimit = 'sfw'",
      sort: ['resourceUpdateTime:desc', 'id:desc'],
      attributesToSearchOn: ['name', 'alias'],
      page: 4,
      hitsPerPage: 12
    })

    expect(result).toEqual({ ids: [5, 4], total: 38 })
    expect(searchMock).toHaveBeenCalledExactlyOnceWith(
      'atri',
      {
        filter: "contentLimit = 'sfw'",
        sort: ['resourceUpdateTime:desc', 'id:desc'],
        attributesToSearchOn: ['name', 'alias'],
        matchingStrategy: 'all',
        rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
        page: 4,
        hitsPerPage: 12,
        attributesToRetrieve: ['id']
      },
      { signal: expect.any(AbortSignal) }
    )
  })

  // 只剩短语的查询没有错拼可滤, 分数从词距算起: 带着阈值, 两个隔得远的短语 (0.25) 与只出现在
  // 介绍里的命中 (0.12) 会被滤掉。有一个词在引号外就照常带阈值
  it.each([
    ['只有短语', '"ら ん す"', undefined],
    ['两个短语', '"ら ん す" "さ く ら"', undefined],
    ['只有排除', '-"お 兄 ち ゃ ん"', undefined],
    ['短语 + 词', '戦国 "ら ん す"', SEARCH_RANKING_SCORE_THRESHOLD],
    ['排除 + 词', '-"b" atri', SEARCH_RANKING_SCORE_THRESHOLD]
  ])('相关性阈值: %s', async (_name, q, threshold) => {
    searchMock.mockResolvedValue({ hits: [], totalHits: 0 })

    await queryGalgameIds({ q, page: 1, hitsPerPage: 12 })

    expect(searchMock.mock.calls[0][1].rankingScoreThreshold).toBe(threshold)
  })

  it('越界页: 命中为空, 总数照样是引擎给的数', async () => {
    searchMock.mockResolvedValue({ hits: [], totalHits: 38 })

    const result = await queryGalgameIds({
      q: 'atri',
      page: 99,
      hitsPerPage: 12
    })

    expect(result).toEqual({ ids: [], total: 38 })
  })

  // SDK 对 2xx 但正文不是 JSON 的应答原样抛 SyntaxError, 正文为空或缺字段时照常 resolve
  // (failure.test.ts 用真实 SDK 钉住)。这些都不是 Meilisearch 的搜索结果
  it.each([
    [
      'SDK 抛 SyntaxError',
      () => Promise.reject(new SyntaxError('Unexpected token <'))
    ],
    ['应答是 undefined', () => Promise.resolve(undefined)],
    ['应答是 {}', () => Promise.resolve({})],
    ['hits 不是数组', () => Promise.resolve({ hits: 'x', totalHits: 1 })],
    ['缺 totalHits', () => Promise.resolve({ hits: [] })]
  ])(
    '应答不是 Meilisearch 的搜索结果 (%s): 抛 MeiliProtocolError',
    async (_name, respond) => {
      searchMock.mockImplementation(respond)

      const thrown = await queryGalgameIds({
        q: '',
        page: 1,
        hitsPerPage: 12
      }).catch((error: unknown) => error)

      expect((thrown as Error).name).toBe('MeiliProtocolError')
    }
  )

  // 归类与日志都交给 withMeiliEngine
  it('SDK 抛出的其他错误原样抛出, 不改名', async () => {
    const failure = Object.assign(new Error('stub'), {
      name: 'MeilisearchApiError'
    })
    searchMock.mockRejectedValue(failure)

    await expect(
      queryGalgameIds({ q: 'atri', page: 1, hitsPerPage: 12 })
    ).rejects.toBe(failure)
  })
})
