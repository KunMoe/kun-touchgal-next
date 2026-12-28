import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  V,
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

import { POST } from '~/app/api/search/tag/route'

const TAGS = [{ id: 1, name: 'kun', count: 3 }]
const COMPANIES = [{ id: 2, name: 'kun soft', count: 5 }]

// 按 count 降序合并, 不带 count 出去
const SUGGESTIONS = [
  { id: 2, type: 'company', mode: 'include', name: 'kun soft' },
  { id: 1, type: 'tag', mode: 'include', name: 'kun' }
]

// 关键词条件与视角无关; 屏蔽的标签在前面的 id.notIn 里
const TAG_KEYWORD_OR = [
  { name: { ilike: '%kun%' } },
  { alias: { hasSome: ['kun'] } }
]

// 会社不受屏蔽标签影响: 每个视角都是同一个条件
const COMPANY_WHERE = {
  OR: [
    { name: { ilike: '%kun%' } },
    { alias: { hasSome: ['kun'] } },
    { parent_brand: { hasSome: ['kun'] } }
  ]
}

const viaRoute = (viewer: MatrixViewer) =>
  record(viewer, async () =>
    readJson(
      await POST(postRequest('/api/search/tag', viewer, { query: ['kun'] }))
    )
  )

beforeEach(() => {
  resetMatrix()
  matrixState.prismaResults = {
    'game_tag.all': TAGS,
    'game_company.all': COMPANIES
  }
})

interface Row {
  viewer: MatrixViewer
  blocked: number[]
}

const rows: Row[] = [
  // 游客也能用联想: 没有会话就没有屏蔽名单, 伪造的 cookie 副本不被采信
  { viewer: V.guest, blocked: [] },
  { viewer: V.guestForged, blocked: [] },
  { viewer: V.staleToken, blocked: [] },
  { viewer: V.userSfw, blocked: [] },
  { viewer: V.userAll, blocked: [] },
  { viewer: V.userNsfw, blocked: [] },
  // DB 里没有屏蔽: cookie 里那份 [7, 8] 的副本不被采信
  { viewer: V.mirrorOnly, blocked: [] },
  { viewer: V.pendingAuthor, blocked: [] },
  { viewer: V.admin, blocked: [] },
  // 屏蔽列表取 DB 的 [10, 20], cookie 里的 [8, 7] 不被采信
  { viewer: V.blockerMirror, blocked: [10, 20] },
  { viewer: V.blockerDb, blocked: [10, 20] },
  { viewer: V.blockerBadEscape, blocked: [10, 20] },
  { viewer: V.blockerBadJson, blocked: [10, 20] },
  { viewer: V.adminBlocker, blocked: [7, 8] }
]

describe('搜索联想 /api/search/tag 视角矩阵 (无页面读取器)', () => {
  it.each(rows)('route: $viewer.name', async (row) => {
    const recording = await viaRoute(row.viewer)

    expect(recording.prisma).toEqual([
      {
        call: 'game_tag.all',
        where: { id: { notIn: row.blocked }, OR: TAG_KEYWORD_OR }
      },
      { call: 'game_company.all', where: COMPANY_WHERE }
    ])
    // 联想不走任何缓存
    expect(recording.redis).toEqual([])
    expect(recording.result).toEqual(SUGGESTIONS)
  })
})
