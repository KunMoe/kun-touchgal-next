import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFixtureFetch } from '~/server/integrations/__tests__/support/fixtureFetch'

// 会社抓取服务端自己再抓一次四个来源 (与编辑页抓取同一套适配器)。用录下的上游应答钉住交给
// ensureCompanies 的名字与官网。用例先在迁移前的代码上写成 (T56), 迁移只改了裁决要改的一处:
// 原先四个来源各自 catch 成空值, 「全挂了」与「确实没有会社」分不出来, 现在报出哪些来源不可用

const { ensureCompaniesMock } = vi.hoisted(() => ({
  ensureCompaniesMock: vi.fn()
}))

vi.mock('~/app/api/edit/processExternalData', () => ({
  ensureCompanies: ensureCompaniesMock
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'
import { gatherAndEnsurePatchCompanies } from '../_gatherCompanies'

let unmatched: string[] = []

const serve = (...fixtures: string[]) => {
  const router = createFixtureFetch(fixtures)
  unmatched = router.unmatched
  vi.stubGlobal('fetch', vi.fn(router.fetchImpl))
}

beforeEach(() => {
  vi.resetAllMocks()
  ensureCompaniesMock.mockResolvedValue(true)
})

afterEach(() => {
  expect(unmatched).toEqual([])
  vi.unstubAllGlobals()
})

describe('gatherAndEnsurePatchCompanies', () => {
  it('四个来源按 vndb → bangumi → steam → dlsite 拼名字, 官网只来自 Steam 与 DLsite、按名字首次出现记', async () => {
    serve(
      'vndb/vn-v1894-slim',
      'bangumi/subject-7708',
      'steam/app-3655150',
      'dlsite/RJ01405813'
    )

    const result = await gatherAndEnsurePatchCompanies(
      1,
      {
        vndbId: 'v1894',
        bangumiId: 7708,
        steamId: 3655150,
        // DLsite 编号转大写后再查
        dlsiteCode: 'rj01405813'
      },
      7
    )

    expect(ensureCompaniesMock).toHaveBeenCalledTimes(1)
    const [patchId, names, uid, state, websites] =
      ensureCompaniesMock.mock.calls[0]
    expect(patchId).toBe(1)
    expect(uid).toBe(7)
    expect(state).toEqual({ tagChanged: false, companyChanged: false })
    // VNDB 的 co 与 ng 都算; Bangumi 三个键按「、」拆开; 同名去重交给 ensureCompanies
    expect(names).toEqual([
      'AKABEiSOFT2',
      'Mixed Up',
      'AKABEiSOFT',
      'SEGA',
      '株式会社レッド・エンタテインメント',
      'Акелла',
      '天人互动',
      '大新資訊股份有限公司',
      'YBM Sisa',
      'NEKO WORKs',
      'NEKOUJI'
    ])
    expect(websites).toEqual(
      new Map([
        ['NEKO WORKs', ['https://store.steampowered.com/developer/nekoworks']],
        [
          'NEKOUJI',
          [
            'https://www.dlsite.com/maniax/circle/profile/=/maker_id/RG01013627.html'
          ]
        ]
      ])
    )
    expect(result).toEqual({ changed: true, fetched: 11, failures: [] })
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('来源失败与「确实没有」分开报: VNDB 400、Bangumi 401、Steam 504 暂不可用, DLsite 404 是没有这部作品', async () => {
    serve(
      'vndb/vn-v99999999-slim',
      'bangumi/subject-172612-bearer-undefined',
      'steam/app-999999999',
      'dlsite/RJ99999999'
    )

    const result = await gatherAndEnsurePatchCompanies(
      1,
      {
        vndbId: 'v99999999',
        bangumiId: 172612,
        steamId: 999999999,
        dlsiteCode: 'RJ99999999'
      },
      7
    )

    expect(result).toMatchObject({ changed: false, fetched: 0 })
    expect(
      result.failures.map(({ dependency, scope }) => ({ dependency, scope }))
    ).toEqual([
      { dependency: 'vndb', scope: 'request' },
      { dependency: 'bangumi', scope: 'misconfigured' },
      { dependency: 'steam', scope: 'transient' }
    ])
    expect(ensureCompaniesMock).not.toHaveBeenCalled()
    // 每个失败的来源在边界上记一行
    expect(vi.mocked(kunLog).mock.calls.map(([, fields]) => fields)).toEqual([
      { source: 'vndb', id: 'v99999999', status: 400, scope: 'request' },
      { source: 'bangumi', id: '172612', status: 401, scope: 'misconfigured' },
      { source: 'steam', id: '999999999', status: 504, scope: 'transient' }
    ])
  })

  it('来源确实没有会社 (VNDB 结果为空) 时没有不可用的来源', async () => {
    serve('vndb/vn-v9999999-slim')

    const result = await gatherAndEnsurePatchCompanies(
      1,
      { vndbId: 'v9999999', bangumiId: null, steamId: null, dlsiteCode: null },
      7
    )

    expect(result).toEqual({ changed: false, fetched: 0, failures: [] })
    expect(ensureCompaniesMock).not.toHaveBeenCalled()
  })
})
