import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import {
  getVndbRelease,
  getVndbSnapshot,
  toVndbDevelopers,
  toVndbImportedTags
} from '~/server/integrations/vndb'

const respond = (body: unknown, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status }))
  )

afterEach(() => {
  vi.unstubAllGlobals()
})

// 编辑页抓取与会社抓取原先各写一份这两条筛选 (会社抓取那份不去重), 现在只有这里
describe('VNDB 导入策略', () => {
  it('开发商只认 co / ng / in 三种制作方类型, 去重', () => {
    expect(
      toVndbDevelopers([
        { name: 'Key', type: 'co' },
        { name: 'NotADeveloper', type: null },
        { name: 'Publisher', type: 'xx' },
        { name: null, type: 'co' },
        { name: 'Circle', type: 'ng' },
        { name: 'Key', type: 'co' },
        { name: 'Someone', type: 'in' }
      ])
    ).toEqual([{ name: 'Key' }, { name: 'Circle' }, { name: 'Someone' }])
  })

  it('标签只取不剧透、非谎言的 cont / tech, 英文名经 TAG_MAP 译名后去重', () => {
    expect(
      toVndbImportedTags([
        { name: 'ADV', spoiler: 0, lie: false, category: 'tech' },
        {
          name: 'Love Overcomes All',
          spoiler: 0,
          lie: false,
          category: 'cont'
        },
        { name: 'Sexual Content', spoiler: 0, lie: false, category: 'ero' },
        { name: 'High School', spoiler: 1, lie: false, category: 'cont' },
        { name: 'Drama', spoiler: 0, lie: true, category: 'cont' },
        { name: 'ADV', spoiler: 0, lie: false, category: 'cont' }
      ])
    ).toEqual(['冒险游戏（ADV）', 'Love Overcomes All'])
  })
})

describe('getVndbSnapshot / getVndbRelease', () => {
  // 查无此条是 200 加空结果, 所以 404 只能是代理地址不对
  it('404 不当「没有这个条目」, 按地址或凭据问题报', async () => {
    respond({ error: 'not found' }, 404)

    await expect(getVndbSnapshot('v1')).rejects.toMatchObject({
      dependency: 'vndb',
      scope: 'misconfigured',
      status: 404
    })
  })

  it('结果项缺了标题: 形状不符, 不在页面上变成「未找到」', async () => {
    respond({ results: [{ titles: [], aliases: [] }] })

    await expect(getVndbSnapshot('v1')).rejects.toMatchObject({
      dependency: 'vndb',
      scope: 'request'
    })
  })

  it('Release 没有关联 VN 时 vndbId 为 null, 由路由说「未能找到关联的 VN ID」', async () => {
    respond({ results: [{ title: 'T', alttitle: 'T', vns: [] }] })

    await expect(getVndbRelease('r1')).resolves.toEqual({
      vndbId: null,
      titles: ['T'],
      released: ''
    })
  })
})
