import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFixtureFetch } from '~/server/integrations/__tests__/support/fixtureFetch'

// T56 迁移之前的特征化用例: 会社抓取是第二条抽取管线, 服务端自己再抓一次四个来源。
// 用录下的上游应答钉住今天交给 ensureCompanies 的名字与官网; 标了「今天」的是裁决要改的现状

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

describe('gatherAndEnsurePatchCompanies (今天)', () => {
  it('四个来源按 vndb → bangumi → steam → dlsite 拼名字, 官网只来自 Steam 与 DLsite、按名字首次出现记', async () => {
    serve(
      'vndb/vn-v1894-companies',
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
    expect(result).toEqual({ changed: true, fetched: 11 })
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('今天: 四个来源全部失败 (VNDB 400、Bangumi 401、Steam 504、DLsite 404) 时不落库、不留日志', async () => {
    serve(
      'vndb/vn-v99999999-companies',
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

    expect(result).toEqual({ changed: false, fetched: 0 })
    expect(ensureCompaniesMock).not.toHaveBeenCalled()
    // 只有已经换成适配器的 Bangumi 在边界上记了一行
    expect(kunLog).toHaveBeenCalledTimes(1)
  })

  it('今天: 来源确实没有会社 (VNDB 结果为空) 与全部失败得到同一个结果, 路由无法区分', async () => {
    serve('vndb/vn-v9999999-companies')

    const result = await gatherAndEnsurePatchCompanies(
      1,
      { vndbId: 'v9999999', bangumiId: null, steamId: null, dlsiteCode: null },
      7
    )

    expect(result).toEqual({ changed: false, fetched: 0 })
    expect(ensureCompaniesMock).not.toHaveBeenCalled()
  })
})
