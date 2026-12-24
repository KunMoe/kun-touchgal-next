import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  getVndbSnapshotMock,
  getSteamSnapshotMock,
  getDlsiteSnapshotMock,
  getBangumiSnapshotMock,
  companyFindManyMock,
  companyCreateManyMock,
  companyUpdateManyMock,
  companyRelationCreateManyAndReturnMock,
  saveManualTagChangeMock,
  invalidateTagCacheMock,
  invalidateCompanyCacheMock
} = vi.hoisted(() => ({
  getVndbSnapshotMock: vi.fn(),
  getSteamSnapshotMock: vi.fn(),
  getDlsiteSnapshotMock: vi.fn(),
  getBangumiSnapshotMock: vi.fn(),
  companyFindManyMock: vi.fn(),
  companyCreateManyMock: vi.fn(),
  companyUpdateManyMock: vi.fn(),
  companyRelationCreateManyAndReturnMock: vi.fn(),
  saveManualTagChangeMock: vi.fn(),
  invalidateTagCacheMock: vi.fn(),
  invalidateCompanyCacheMock: vi.fn()
}))

vi.mock('~/server/integrations/vndb', () => ({
  getVndbSnapshot: getVndbSnapshotMock
}))

vi.mock('~/server/integrations/steam', () => ({
  getSteamSnapshot: getSteamSnapshotMock
}))

vi.mock('~/server/integrations/dlsite', () => ({
  getDlsiteSnapshot: getDlsiteSnapshotMock
}))

vi.mock('~/server/integrations/bangumi', () => ({
  getBangumiSnapshot: getBangumiSnapshotMock
}))

vi.mock('~/app/api/edit/batchTag', () => ({
  saveManualTagChange: saveManualTagChangeMock
}))

vi.mock('~/server/tag/cache', () => ({
  invalidateTagListCache: invalidateTagCacheMock
}))

vi.mock('~/server/company/cache', () => ({
  invalidateCompanyListCache: invalidateCompanyCacheMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game_company: {
      all: companyFindManyMock,
      createAndCount: companyCreateManyMock,
      updateAndCount: companyUpdateManyMock
    },
    game_company_relation: {
      createAll: companyRelationCreateManyAndReturnMock
    }
  })
)

import { DependencyFailure } from '~/lib/resilience/failure'
import { gatherAndEnsureGameCompanies } from '~/app/api/game/introduction/company/_gatherCompanies'

beforeEach(() => {
  vi.clearAllMocks()
  getVndbSnapshotMock.mockResolvedValue({ tags: [], developers: [] })
  getSteamSnapshotMock.mockResolvedValue({ tags: [], developers: [] })
  getDlsiteSnapshotMock.mockResolvedValue(null)
  getBangumiSnapshotMock.mockResolvedValue(null)
  companyFindManyMock.mockResolvedValue([])
  companyCreateManyMock.mockResolvedValue(1)
  companyUpdateManyMock.mockResolvedValue(1)
  companyRelationCreateManyAndReturnMock.mockResolvedValue([{ company_id: 1 }])
  invalidateTagCacheMock.mockResolvedValue(undefined)
  invalidateCompanyCacheMock.mockResolvedValue(undefined)
})

describe('gatherAndEnsureGameCompanies', () => {
  it('merges four sources into a single dedup company creation with per-source websites', async () => {
    getVndbSnapshotMock.mockResolvedValue({
      tags: [],
      developers: [{ name: 'Key' }]
    })
    getBangumiSnapshotMock.mockResolvedValue({
      tags: [],
      developers: [{ name: 'Key' }]
    })
    getSteamSnapshotMock.mockResolvedValue({
      tags: [],
      developers: [{ name: 'Navel', website: 'https://navel.example.com' }]
    })
    getDlsiteSnapshotMock.mockResolvedValue({
      tags: [],
      developers: [{ name: 'Key', website: 'https://key.example.com' }]
    })

    const result = await gatherAndEnsureGameCompanies(
      1,
      { vndbId: 'v1', bangumiId: 100, steamId: 200, dlsiteCode: 'RJ1' },
      7
    )

    expect(companyCreateManyMock).toHaveBeenCalledTimes(1)
    const data = companyCreateManyMock.mock.calls[0][0].data as {
      name: string
      official_website: string[]
    }[]
    expect(data).toHaveLength(2)
    const key = data.find((c) => c.name === 'Key')
    const navel = data.find((c) => c.name === 'Navel')
    expect(key?.official_website).toEqual(['https://key.example.com'])
    expect(navel?.official_website).toEqual(['https://navel.example.com'])
    expect(result.changed).toBe(true)
  })

  it('only queries sources that have an external id', async () => {
    getVndbSnapshotMock.mockResolvedValue({
      tags: [],
      developers: [{ name: 'Key' }]
    })

    await gatherAndEnsureGameCompanies(
      1,
      { vndbId: 'v1', bangumiId: null, steamId: null, dlsiteCode: null },
      7
    )

    expect(getVndbSnapshotMock).toHaveBeenCalledTimes(1)
    expect(getBangumiSnapshotMock).not.toHaveBeenCalled()
    expect(getSteamSnapshotMock).not.toHaveBeenCalled()
    expect(getDlsiteSnapshotMock).not.toHaveBeenCalled()
    expect(companyCreateManyMock).toHaveBeenCalledTimes(1)
  })

  it('short-circuits without touching the database when no source yields a name', async () => {
    const result = await gatherAndEnsureGameCompanies(
      1,
      { vndbId: 'v1', bangumiId: 100, steamId: 200, dlsiteCode: 'RJ1' },
      7
    )

    expect(result).toEqual({ changed: false, fetched: 0, failures: [] })
    expect(companyCreateManyMock).not.toHaveBeenCalled()
  })

  it('reports a failed source and still links what the others returned', async () => {
    getVndbSnapshotMock.mockRejectedValue(
      new DependencyFailure({
        dependency: 'vndb',
        scope: 'transient',
        message: 'down'
      })
    )
    getSteamSnapshotMock.mockResolvedValue({
      tags: [],
      developers: [{ name: 'Navel' }]
    })

    const result = await gatherAndEnsureGameCompanies(
      1,
      { vndbId: 'v1', bangumiId: null, steamId: 200, dlsiteCode: null },
      7
    )

    expect(result.fetched).toBe(1)
    expect(result.failures.map((failure) => failure.dependency)).toEqual([
      'vndb'
    ])
    const data = companyCreateManyMock.mock.calls[0][0].data as {
      name: string
    }[]
    expect(data.map((c) => c.name)).toEqual(['Navel'])
  })

  // 代码缺陷不该被说成「这个来源暂不可用」
  it('rethrows a failure that is not an upstream failure', async () => {
    const bug = new TypeError('boom')
    getSteamSnapshotMock.mockRejectedValue(bug)

    await expect(
      gatherAndEnsureGameCompanies(
        1,
        { vndbId: null, bangumiId: null, steamId: 200, dlsiteCode: null },
        7
      )
    ).rejects.toBe(bug)
  })
})
