import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { createFixtureFetch } from '~/server/integrations/__tests__/support/fixtureFetch'

// 用开发机上录下的上游应答 (server/integrations/__tests__/__fixtures__/, 录制脚本见
// support/fixtureFetch.ts) 钉住五条抓取路由的输出。这些用例先在迁移前的代码上写成 (T56),
// 迁到 server/integrations 的适配器时只改了裁决要改的几处: D21-01 (Bangumi 的非 2xx 不再一律
// 「未找到」)、DLsite 不存在的作品报「未找到」、应答形状 (开发商带官网、发售日期缺省为空串、
// DLsite 不再转发上游原始对象)。断言逐字段写

const { verifyHeaderCookieMock, abuseGateMock } = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  abuseGateMock: vi.fn()
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))
// 不 mock 的话会去连真实 Redis (连上就写计数, 连不上就放行)
vi.mock('~/server/abuse/budget', () => ({ kunAbuseGate: abuseGateMock }))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'
import { POST as bangumiPost } from '../bangumi/route'
import { POST as vndbDetailsPost } from '../vndb/details/route'
import { POST as vndbRelationPost } from '../vndb/relation/route'
import { POST as steamPost } from '../steam/route'
import { POST as dlsitePost } from '../dlsite/route'

type RouteHandler = (req: NextRequest) => Promise<Response>

let unmatched: string[] = []

const serve = (...fixtures: string[]) => {
  const router = createFixtureFetch(fixtures)
  unmatched = router.unmatched
  vi.stubGlobal('fetch', vi.fn(router.fetchImpl))
}

const call = async (
  handler: RouteHandler,
  path: string,
  body: Record<string, string>
) => {
  const res = await handler(
    new NextRequest(`http://localhost/api/edit/${path}`, {
      method: 'POST',
      body: JSON.stringify(body)
    })
  )
  return res.json()
}

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 1 })
  abuseGateMock.mockResolvedValue(null)
})

afterEach(() => {
  // 每个用例只登记它要用的样本, 发出去的请求必须都认得出来
  expect(unmatched).toEqual([])
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const names = (...values: string[]) => values.map((name) => ({ name }))

// 适配器 server/integrations/bangumi.ts (T56 S2)。令牌按用例显式给或清空, 不依赖本机 .env
describe('POST /api/edit/bangumi', () => {
  beforeEach(() => {
    vi.stubEnv('KUN_BANGUMI_TOKEN', '')
  })

  it('游戏条目: 名称、中文名、发售日期原样给出, 标签剔除脏词表、保留顺序', async () => {
    serve('bangumi/subject-200763')

    const result = await call(bangumiPost, 'bangumi', { bangumiId: '200763' })

    expect(result.name).toBe('Summer Pockets')
    expect(result.nameCn).toBe('夏日口袋')
    expect(result.released).toBe('2018-06-29')
    // PC、游戏、汉化、神作、Android、iOS 在 lib/bgmDirtyTag.ts 里, 被剔除
    expect(result.tags).toEqual([
      'key',
      'Galgame',
      '麻枝准',
      '全年龄',
      '新島夕',
      '水月陵',
      '和泉つばす',
      '2018',
      '催泪',
      'na-ga',
      'GAL',
      '新岛夕',
      'AVG',
      'VisualArt',
      '魁',
      'ADV',
      '治愈',
      '这是要搞事',
      '剧情',
      '纯爱',
      'ハサマ',
      '折户伸治',
      '小原好美',
      '高森奈津美'
    ])
    // 只按「、」拆, 「VISUAL ARTS / Key」整串是一个会社名
    expect(result.developers).toEqual(names('VISUAL ARTS / Key'))
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('开发 / 发行 / 游戏开发商三个键的字符串值按「、」拆开后合并去重, 保留首次出现的顺序', async () => {
    serve('bangumi/subject-7708')

    const result = await call(bangumiPost, 'bangumi', { bangumiId: '7708' })

    expect(result.developers).toEqual(
      names(
        'SEGA',
        '株式会社レッド・エンタテインメント',
        'Акелла',
        '天人互动',
        '大新資訊股份有限公司',
        'YBM Sisa'
      )
    )
    expect(result.tags).not.toContain('PC')
    expect(result.tags).not.toContain('PSP')
    expect(result.tags).toHaveLength(26)
  })

  it('数组形的 infobox 值逐项取 v', async () => {
    serve('bangumi/subject-2134')

    const result = await call(bangumiPost, 'bangumi', { bangumiId: '2134' })

    expect(result.developers).toEqual(
      names('黄昏フロンティア', '上海アリス幻樂団')
    )
  })

  it('带 k 的数组项只取 v; 不按热度过滤 (count 为 1 的也保留, D21-02 站长裁定不恢复阈值)', async () => {
    serve('bangumi/subject-7885')

    const result = await call(bangumiPost, 'bangumi', { bangumiId: '7885' })

    expect(result.developers).toEqual(
      names('Dwango', 'スクウェア・エニックス', '大宇資訊', '易玩通网')
    )
    expect(result.tags).toContain('雪山')
    expect(result.tags).toContain('SQUARE_ENIX')
    expect(result.tags).not.toContain('神作')
  })

  it('配了令牌时 404 报「未找到」且不记日志', async () => {
    vi.stubEnv('KUN_BANGUMI_TOKEN', 'token')
    serve('bangumi/subject-999999999-anonymous')

    const result = await call(bangumiPost, 'bangumi', {
      bangumiId: '999999999'
    })

    expect(result).toBe('未找到对应的 Bangumi 条目')
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 匿名请求看不到非全年龄的条目, 与不存在的条目一样回 404: 分不出来, 按凭据问题报
  it.each([
    ['NSFW 条目的匿名应答', 'bangumi/subject-172612-anonymous', '172612'],
    ['不存在的条目', 'bangumi/subject-999999999-anonymous', '999999999']
  ])('没配令牌时 404 (%s) 报暂不可用并记一行', async (_label, fixture, id) => {
    serve(fixture)

    const result = await call(bangumiPost, 'bangumi', { bangumiId: id })

    expect(result).toBe('Bangumi 暂不可用, 请联系站长')
    expect(kunLog).toHaveBeenCalledExactlyOnceWith(
      'external.request_failed',
      { source: 'bangumi', id, status: 404, scope: 'misconfigured' },
      expect.anything()
    )
  })

  it('令牌无效的 401 不再报「未找到」, 记一行 (D21-01)', async () => {
    vi.stubEnv('KUN_BANGUMI_TOKEN', 'expired')
    serve('bangumi/subject-172612-bearer-undefined')

    const result = await call(bangumiPost, 'bangumi', { bangumiId: '172612' })

    expect(result).toBe('Bangumi 暂不可用, 请联系站长')
    expect(kunLog).toHaveBeenCalledExactlyOnceWith(
      'external.request_failed',
      { source: 'bangumi', id: '172612', status: 401, scope: 'misconfigured' },
      expect.anything()
    )
  })

  it('没配令牌就不带 Authorization 头 (空令牌的 `Bearer ` 会被当成无效凭据)', async () => {
    serve('bangumi/subject-200763')

    await call(bangumiPost, 'bangumi', { bangumiId: '200763' })
    vi.stubEnv('KUN_BANGUMI_TOKEN', 'token')
    await call(bangumiPost, 'bangumi', { bangumiId: '200763' })

    const headersOf = (index: number) =>
      vi.mocked(fetch).mock.calls[index][1]?.headers as Record<string, string>
    expect(headersOf(0)).not.toHaveProperty('Authorization')
    expect(headersOf(1)).toMatchObject({ Authorization: 'Bearer token' })
  })
})

// 适配器 server/integrations/vndb.ts (T56 S3), 只请求读到的列
describe('POST /api/edit/vndb/details', () => {
  it('标题: 日文标题在前, 再是主标题、其余语言的标题与别名; 标签只取非剧透、非谎言的 cont / tech 并经 TAG_MAP 译名', async () => {
    serve('vndb/vn-v1894-slim')

    // 路由把 ID 转小写后再查
    const result = await call(vndbDetailsPost, 'vndb/details', {
      vndbId: 'V1894'
    })

    expect(result.titles).toEqual([
      'ア プロフィール',
      'A profile',
      '凝视那侧脸 ～a profile 完全版～',
      'Sonoyoko',
      'その横顔を見つめてしまう ～A profile 完全版～'
    ])
    expect(result.released).toBe('2005-01-21')
    // ero 类、spoiler > 0 与 lie 的 (Heroine with Multiple Personalities) 不要;
    // TAG_MAP 里没有的 (Love Overcomes All) 保留英文原名
    expect(result.tags).toEqual([
      '冒险游戏（ADV）',
      '高中',
      '现代地球',
      '恋爱',
      '男性主人公',
      '戏剧',
      '多分支结局',
      '强制游玩顺序',
      '母亲型配角',
      '游戏早期出现分支剧情',
      '大小姐女主角',
      '体育',
      '主人公的幼驯染女主角',
      '虚构的现代日本城镇',
      '主人公有非血缘姐姐妹妹',
      '胆小女主角',
      '简短文字为主的场景',
      '学生女主角',
      '日常片段',
      '学生主人公',
      '暖人心田/泣',
      '大量事件CG',
      '有呆毛的女主角',
      '无意义的选项',
      '幼稚暴力女主角',
      '高中生主人公',
      '懒惰女主角',
      '半孤儿主人公',
      '半孤儿女主角',
      '贫乳女主角(非萝莉)',
      '无“点击时保留声音”选项',
      '仅平涂',
      'Love Overcomes All',
      '戏剧性的三角恋',
      '高中生女主角',
      '主人公的妹妹女主角'
    ])
    // co 与 ng 都算开发商
    expect(result.developers).toEqual(
      names('AKABEiSOFT2', 'Mixed Up', 'AKABEiSOFT')
    )
  })

  it('上游的 released 为 null 时给空串 (与其余来源一致, 表单保留原值)', async () => {
    serve('vndb/vn-v787-slim')

    const result = await call(vndbDetailsPost, 'vndb/details', {
      vndbId: 'v787'
    })

    expect(result.released).toBe('')
    expect(result.titles).toEqual([
      'おまかせ！とらぶる天使（エンジェル）',
      'Omakase! Trouble Angel',
      'まか天'
    ])
    expect(result.tags).toEqual([
      '男性主人公',
      '孤儿院',
      '地图移动',
      '修女女主角',
      '眼镜娘女主角'
    ])
    expect(result.developers).toEqual(names('Bottomless'))
  })

  it('上游的 released 为 "TBA" 时原样给出', async () => {
    serve('vndb/vn-v7720-slim')

    const result = await call(vndbDetailsPost, 'vndb/details', {
      vndbId: 'v7720'
    })

    expect(result.released).toBe('TBA')
    expect(result.titles).toEqual(['ジャスミン', 'Jasmine'])
    expect(result.tags).toEqual(['无色情内容'])
    expect(result.developers).toEqual(names('AQUAPLUS'))
  })

  it('结果为空报「未找到」且不记日志', async () => {
    serve('vndb/vn-v9999999-slim')

    const result = await call(vndbDetailsPost, 'vndb/details', {
      vndbId: 'v9999999'
    })

    expect(result).toBe('未找到对应的 VNDB 条目')
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('上游 400 (ID 超出它的取值范围, 纯文本应答) 报请求失败并记一行', async () => {
    serve('vndb/vn-v99999999-slim')

    const result = await call(vndbDetailsPost, 'vndb/details', {
      vndbId: 'v99999999'
    })

    expect(result).toBe('VNDB API 请求失败')
    expect(kunLog).toHaveBeenCalledExactlyOnceWith(
      'external.request_failed',
      { source: 'vndb', id: 'v99999999', status: 400, scope: 'request' },
      expect.objectContaining({
        message: 'vndb responded with status 400'
      })
    )
  })
})

describe('POST /api/edit/vndb/relation', () => {
  it('Release 的标题在前、alttitle 在后, 所属 VN 取第一个', async () => {
    serve('vndb/release-r5370')

    const result = await call(vndbRelationPost, 'vndb/relation', {
      relationId: 'R5370'
    })

    expect(result).toEqual({
      vndbId: 'v1894',
      titles: ['A profile', 'ア プロフィール'],
      released: '2005-01-21'
    })
  })

  it('alttitle 为 null 时只有一个标题', async () => {
    serve('vndb/release-r15767')

    const result = await call(vndbRelationPost, 'vndb/relation', {
      relationId: 'r15767'
    })

    expect(result.titles).toEqual([
      'Sono Yokogao o Mitsumete Shimau ~A Profile Kanzenban~'
    ])
    expect(result.released).toBe('2011-10-04')
  })

  it('结果为空报「未找到」且不记日志', async () => {
    serve('vndb/release-r9999999')

    const result = await call(vndbRelationPost, 'vndb/relation', {
      relationId: 'r9999999'
    })

    expect(result).toBe('未找到对应的 VNDB Release')
    expect(kunLog).not.toHaveBeenCalled()
  })
})

// 适配器 server/integrations/steam.ts (T56 S4)
describe('POST /api/edit/steam', () => {
  it('名称、别名、发售日期、标签与开发商 (链接作官网) 原样给出', async () => {
    serve('steam/app-3655150')

    const result = await call(steamPost, 'steam', { steamId: '3655150' })

    expect(result.name).toBe('NEKOPARA After')
    expect(result.aliases).toEqual({
      english: 'NEKOPARA After',
      japanese: 'NEKOPARA After',
      tchinese: 'NEKOPARA After'
    })
    expect(result.released).toBe('2025-06-30')
    // lib/steamDirtyTag.ts 现在在线路径也用, 只是表还是空的
    expect(result.tags).toEqual([
      '可爱',
      '视觉小说',
      '色情内容',
      '动漫色情',
      '动漫',
      '休闲',
      '第一人称射击',
      '冒险',
      '恋爱模拟',
      '裸露',
      '2D',
      '欢乐',
      '剧情丰富',
      '单人',
      '情感',
      '独立',
      '2D 平台',
      '心理恐怖',
      '好评原声音轨',
      '射击'
    ])
    expect(result.developers).toEqual([
      {
        name: 'NEKO WORKs',
        website: 'https://store.steampowered.com/developer/nekoworks'
      }
    ])
  })

  it('2957880 (原先返回键错位、名称为空的样本) 上游已修好, 名称有值', async () => {
    serve('steam/app-2957880')

    const result = await call(steamPost, 'steam', { steamId: '2957880' })

    expect(result.name).toBe('Witch Potions - Craft of Lust')
    expect(result.released).toBe('2026-11-23')
    expect(result.developers).toEqual([
      {
        name: 'LovePotion',
        website: 'https://store.steampowered.com/curator/45221803'
      }
    ])
  })

  it('上游的 releaseDate 为 null 时给空串', async () => {
    serve('steam/app-250820')

    const result = await call(steamPost, 'steam', { steamId: '250820' })

    expect(result.name).toBe('SteamVR')
    expect(result.released).toBe('')
  })

  // 站长 11-30 裁定名称为空时不导入 (不只导入标签与会社), 但要与「没有这个游戏」分开说
  it('名称为空时报数据不完整, 不当「未找到」', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              success: true,
              data: { name: null, tags: ['视觉小说'], developers: [] }
            })
          )
      )
    )

    const result = await call(steamPost, 'steam', { steamId: '2957880' })

    expect(result).toBe('Steam 数据不完整 (名称为空)')
  })

  // 应答体不进日志: 504 的错误页按请求头不同可能是带调用方 IP 的 HTML
  it('不存在的 appid: 代理回 504 纯文本, 报请求失败并记一行 (不带应答体)', async () => {
    serve('steam/app-999999999')

    const result = await call(steamPost, 'steam', { steamId: '999999999' })

    expect(result).toBe('Steam API 请求失败')
    expect(kunLog).toHaveBeenCalledExactlyOnceWith(
      'external.request_failed',
      { source: 'steam', id: '999999999', status: 504, scope: 'transient' },
      expect.objectContaining({
        message: 'steam responded with status 504'
      })
    )
  })
})

// 适配器 server/integrations/dlsite.ts (T56 S4): 不再把上游对象原样转给浏览器
describe('POST /api/edit/dlsite', () => {
  it('标签在服务端拆好, 社团作会社、社团页作官网', async () => {
    serve('dlsite/RJ01405813')

    const result = await call(dlsitePost, 'dlsite', { code: 'RJ01405813' })

    expect(result).toEqual({
      titleDefault: 'CYANBRAIN',
      titleJp: 'CYANBRAIN/シアンブレイン',
      titleEn: 'CYANBRAIN',
      released: '2025-08-12',
      tags: [
        '特殊癖好/变态',
        '科幻',
        '暴力',
        '肛交',
        '异种X',
        '机械X',
        '虫X',
        '虐待/ryona'
      ],
      developers: [
        {
          name: 'NEKOUJI',
          website:
            'https://www.dlsite.com/maniax/circle/profile/=/maker_id/RG01013627.html'
        }
      ]
    })
  })

  it('小写的 VJ 编号先转大写再查', async () => {
    serve('dlsite/VJ01000452')

    const result = await call(dlsitePost, 'dlsite', { code: 'vj01000452' })

    expect(result.titleJp).toBe('創神のアルスマグナ')
    expect(result.developers[0].name).toBe('ninetail/dualtail')
    expect(result.tags).toEqual([
      '青梅竹马',
      '女王/公主',
      '室外',
      '学校/学园',
      '奇幻',
      '野外/野战',
      '兽耳'
    ])
  })

  it('不存在的作品 (404 DLSITE_PRODUCT_NOT_FOUND) 报「未找到」, 不记日志', async () => {
    serve('dlsite/RJ99999999')

    const result = await call(dlsitePost, 'dlsite', { code: 'RJ99999999' })

    expect(result).toBe('未找到对应的 DLSite 数据')
    expect(kunLog).not.toHaveBeenCalled()
  })
})
