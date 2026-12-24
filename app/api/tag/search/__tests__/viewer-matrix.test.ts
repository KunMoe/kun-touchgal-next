import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  V,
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
  'next/headers',
  async () =>
    (await import('~/server/viewer/__tests__/viewerMatrix')).nextHeadersModule
)
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: (await import('~/server/viewer/__tests__/viewerMatrix')).memoCache
}))

import { POST } from '~/app/api/tag/search/route'

const TAGS = [{ id: 1, name: 'kun', count: 3, alias: [] }]

// 关键词条件与视角无关; 屏蔽的标签在前面的 id.notIn 里
const KEYWORD_OR = [
  {
    OR: [{ name: { ilike: '%kun%' } }, { alias: { hasSome: ['kun'] } }]
  }
]

const viaRoute = (viewer: MatrixViewer) =>
  record(viewer, async () =>
    readJson(
      await POST(postRequest('/api/tag/search', viewer, { query: ['kun'] }))
    )
  )

beforeEach(() => {
  resetMatrix()
  matrixState.prismaResults = { 'game_tag.all': TAGS }
})

const anonymousViewers = [V.guest, V.guestForged, V.staleToken]

interface Row {
  viewer: MatrixViewer
  where: object
}

const rows: Row[] = [
  { viewer: V.userSfw, where: { id: { notIn: [] }, OR: KEYWORD_OR } },
  { viewer: V.userAll, where: { id: { notIn: [] }, OR: KEYWORD_OR } },
  { viewer: V.userNsfw, where: { id: { notIn: [] }, OR: KEYWORD_OR } },
  // DB 里没有屏蔽: cookie 里那份 [7, 8] 的副本不被采信
  { viewer: V.mirrorOnly, where: { id: { notIn: [] }, OR: KEYWORD_OR } },
  { viewer: V.pendingAuthor, where: { id: { notIn: [] }, OR: KEYWORD_OR } },
  { viewer: V.admin, where: { id: { notIn: [] }, OR: KEYWORD_OR } },
  // 屏蔽列表取 DB 的 [10, 20], cookie 里的 [8, 7] 不被采信; notIn 原样沿用 DB 里的顺序
  {
    viewer: V.blockerMirror,
    where: { id: { notIn: [10, 20] }, OR: KEYWORD_OR }
  },
  {
    viewer: V.blockerDb,
    where: { id: { notIn: [10, 20] }, OR: KEYWORD_OR }
  },
  {
    viewer: V.blockerBadEscape,
    where: { id: { notIn: [10, 20] }, OR: KEYWORD_OR }
  },
  {
    viewer: V.blockerBadJson,
    where: { id: { notIn: [10, 20] }, OR: KEYWORD_OR }
  },
  {
    viewer: V.adminBlocker,
    where: { id: { notIn: [7, 8] }, OR: KEYWORD_OR }
  }
]

describe('标签搜索 /api/tag/search 视角矩阵 (无页面读取器)', () => {
  it.each(anonymousViewers)('route: $name → 用户未登录', async (viewer) => {
    const recording = await viaRoute(viewer)

    expect(recording.result).toBe('用户未登录')
    expect(interactions(recording)).toEqual({
      prisma: [],
      redis: [],
      meili: []
    })
  })

  it.each(rows)('route: $viewer.name', async (row) => {
    const recording = await viaRoute(row.viewer)

    expect(recording.prisma).toEqual([
      { call: 'game_tag.all', where: row.where }
    ])
    // 标签搜索不走任何缓存
    expect(recording.redis).toEqual([])
    expect(recording.result).toEqual(TAGS)
  })
})
