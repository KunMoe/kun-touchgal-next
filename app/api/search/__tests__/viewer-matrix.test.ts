import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ALL,
  NSFW_ONLY,
  SFW,
  SFW_BLOCK_10_20,
  SFW_BLOCK_7_8,
  V,
  hydrationQueries,
  interactions,
  matrixState,
  postRequest,
  readJson,
  record,
  resetMatrix,
  type MatrixViewer
} from '~/server/viewer/__tests__/viewerMatrix'

vi.mock(
  '~/server/auth/session',
  async () => (await import('~/server/viewer/__tests__/viewerMatrix')).jwtModule
)
vi.mock(
  '~/lib/redis',
  async () =>
    (await import('~/server/viewer/__tests__/viewerMatrix')).redisModule
)
vi.mock(
  '~/prisma/index',
  async () =>
    (await import('~/server/viewer/__tests__/viewerMatrix')).prismaModule
)
vi.mock(
  '~/prisma',
  async () =>
    (await import('~/server/viewer/__tests__/viewerMatrix')).prismaModule
)
vi.mock(
  '~/server/resource/pendingResourceCache',
  async () =>
    (await import('~/server/viewer/__tests__/viewerMatrix'))
      .pendingResourceModule
)
vi.mock(
  '~/lib/meilisearch',
  async () =>
    (await import('~/server/viewer/__tests__/viewerMatrix')).meiliModule
)
vi.mock(
  '~/server/search/query',
  async () =>
    (await import('~/server/viewer/__tests__/viewerMatrix')).searchQueryModule
)
vi.mock(
  '~/server/search/resolve',
  async () =>
    (await import('~/server/viewer/__tests__/viewerMatrix')).searchResolveModule
)
vi.mock(
  'next/headers',
  async () =>
    (await import('~/server/viewer/__tests__/viewerMatrix')).nextHeadersModule
)
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: (await import('~/server/viewer/__tests__/viewerMatrix')).memoCache
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { POST } from '~/app/api/search/route'

// 单个普通关键词 (不是 vndb / dlsite 精确 ID), 其余筛选全为默认
const BODY = {
  queryString: '[{"type":"keyword","name":"kun"}]',
  limit: 24,
  searchOption: {
    searchInIntroduction: false,
    searchInAlias: false,
    searchInTag: false
  },
  page: 1,
  selectedType: 'all',
  selectedLanguage: 'all',
  selectedPlatform: 'all',
  sortField: 'resource_update_time',
  sortOrder: 'desc',
  selectedYears: ['all'],
  selectedMonths: ['all'],
  minRatingCount: 0
}

const EMPTY_LIST = { galgames: [], total: 0 }
const INDEX_HITS = [3, 1]

// 三个检索选项都关闭时 buildKeywordCondition('kun') 的输出
const KEYWORD_KUN = {
  OR: [
    { name: { ilike: '%kun%' } },
    { vndb_id: 'kun' },
    { vndb_relation_id: 'kun' },
    { dlsite_code: 'kun' }
  ]
}

// Prisma 降级路径: 关键词条件加这个视角的可见性 (年月 all、minRatingCount 0 不加其他条件)
const prismaQueries = (game: object) => {
  const where = { ...KEYWORD_KUN, ...game }
  return [
    { call: 'game.count', where },
    { call: 'game.all', where }
  ]
}

interface SearchRow {
  viewer: MatrixViewer
  game: object
  filter: string
}

// 搜索不读写任何缓存, 也没有「个人视角」
const rows: SearchRow[] = [
  { viewer: V.guest, game: SFW, filter: 'contentLimit = "sfw"' },
  { viewer: V.guestForged, game: SFW, filter: 'contentLimit = "sfw"' },
  { viewer: V.staleToken, game: SFW, filter: 'contentLimit = "sfw"' },
  { viewer: V.userSfw, game: SFW, filter: 'contentLimit = "sfw"' },
  // 全部可见时没有任何子句, 传给 Meilisearch 的是空串
  { viewer: V.userAll, game: ALL, filter: '' },
  { viewer: V.userNsfw, game: NSFW_ONLY, filter: 'contentLimit = "nsfw"' },
  {
    viewer: V.blockerMirror,
    game: SFW_BLOCK_10_20,
    filter: 'contentLimit = "sfw" AND NOT tagIds IN [10, 20]'
  },
  {
    viewer: V.blockerDb,
    game: SFW_BLOCK_10_20,
    filter: 'contentLimit = "sfw" AND NOT tagIds IN [10, 20]'
  },
  {
    viewer: V.blockerBadEscape,
    game: SFW_BLOCK_10_20,
    filter: 'contentLimit = "sfw" AND NOT tagIds IN [10, 20]'
  },
  {
    viewer: V.blockerBadJson,
    game: SFW_BLOCK_10_20,
    filter: 'contentLimit = "sfw" AND NOT tagIds IN [10, 20]'
  },
  { viewer: V.mirrorOnly, game: SFW, filter: 'contentLimit = "sfw"' },
  { viewer: V.pendingAuthor, game: SFW, filter: 'contentLimit = "sfw"' },
  { viewer: V.admin, game: SFW, filter: 'contentLimit = "sfw"' },
  {
    viewer: V.adminBlocker,
    game: SFW_BLOCK_7_8,
    filter: 'contentLimit = "sfw" AND NOT tagIds IN [7, 8]'
  }
]

const viaRoute = (viewer: MatrixViewer) =>
  record(viewer, async () =>
    readJson(await POST(postRequest('/api/search', viewer, BODY)))
  )

beforeEach(() => {
  resetMatrix()
})

describe('/api/search POST 视角矩阵 (Meilisearch 关闭)', () => {
  it.each(rows)('route: $viewer.name', async (row) => {
    const recording = await viaRoute(row.viewer)

    expect(interactions(recording)).toEqual({
      prisma: prismaQueries(row.game),
      redis: [],
      meili: []
    })
    expect(recording.result).toEqual({
      ...EMPTY_LIST,
      engine: 'basic',
      phonetic: false
    })
  })
})

describe('/api/search POST 视角矩阵 (Meilisearch 开启)', () => {
  beforeEach(() => {
    matrixState.meiliEnabled = true
  })

  // 主查询 0 条, 按读音再查一次: 第二次查询套的是同一个视角的分级与屏蔽标签
  it.each(rows)('route: $viewer.name', async (row) => {
    const recording = await viaRoute(row.viewer)

    expect(interactions(recording)).toEqual({
      prisma: [],
      redis: [],
      meili: [
        { filter: row.filter },
        {
          filter: ['namePinyin = "kun"', row.filter]
            .filter(Boolean)
            .join(' AND ')
        }
      ]
    })
    expect(recording.result).toEqual({
      ...EMPTY_LIST,
      engine: 'meili',
      phonetic: false
    })
  })

  // 索引只给 id: 卡片回 PG 取, 套的是同一个视角的可见性
  it.each(rows)('route, 索引有命中: $viewer.name', async (row) => {
    matrixState.meiliIds = INDEX_HITS

    const recording = await viaRoute(row.viewer)

    expect(interactions(recording)).toEqual({
      prisma: hydrationQueries(INDEX_HITS, row.game),
      redis: [],
      meili: [{ filter: row.filter }]
    })
  })
})
