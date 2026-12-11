import { describe, expect, it } from 'vitest'
import {
  classifyPurchaseLink,
  createPurchaseClaimTable,
  planPurchaseSections
} from '~/migration/purchaseSection/plan'
import type {
  PurchaseClaims,
  PurchasePlan,
  PurchaseRow
} from '~/migration/purchaseSection/plan'

const LINK_TEXT = '点我前往购买, 游戏官网可能需要代理打开'
const BODY = '## 游戏介绍\n\n这是一段足够长的游戏介绍, 用来垫在段前。'

const DLSITE_URL =
  'https://www.dlsite.com/maniax/work/=/product_id/RJ01405813.html'
const STEAM_URL = 'https://store.steampowered.com/app/1234560/Some_Game/'
const OFFICIAL_URL = 'https://www.getchu.com/soft.phtml?id=1234567'

const kunLink = (href: string) =>
  `::kun-link{href="${href}" text="${LINK_TEXT}"}`

const section = (line: string) => `## 支持正版\n\n${line}`

const withSection = (href: string) => `${BODY}\n\n${section(kunLink(href))}`

const row = (
  introduction: string,
  stored: Partial<PurchaseRow> = {}
): PurchaseRow => ({
  introduction,
  dlsiteCode: null,
  steamId: null,
  officialLink: null,
  ...stored
})

const FREE: PurchaseClaims = {
  dlsite: () => undefined,
  steam: () => undefined
}

const heldBy = (patchId: number): PurchaseClaims => ({
  dlsite: () => patchId,
  steam: () => patchId
})

const migrated = (plan: PurchasePlan) => {
  if (plan.kind !== 'migrate') {
    throw new Error(`没有认出来: ${plan.reason}`)
  }
  return plan
}

describe('classifyPurchaseLink', () => {
  it.each([
    [DLSITE_URL, 'RJ01405813'],
    // 楼层、协议、.html 后的斜杠与查询串都不影响
    [
      'http://www.dlsite.com/pro/work/=/product_id/VJ015443.html/?locale=zh_CN',
      'VJ015443'
    ],
    [
      'https://dlsite.com/home-touch/work/=/product_id/RJ123456.html',
      'RJ123456'
    ],
    [
      'https://www.dlsite.com/maniax/announce/=/product_id/RJ01234567.html',
      'RJ01234567'
    ],
    [
      'https://www.dlsite.com/maniax/dlaf/=/link/work/aid/vndb/id/RJ298293.html',
      'RJ298293'
    ],
    // 编号统一成大写
    [
      'https://www.dlsite.com/maniax/dlaf/=/t/s/link/work/aid/kungal/id/rj01405813.html',
      'RJ01405813'
    ]
  ])('DLsite 商品页 %s', (href, code) => {
    expect(classifyPurchaseLink(href)).toEqual({ kind: 'dlsite', code })
  })

  it.each([
    [STEAM_URL],
    ['https://store.steampowered.com/app/1234560'],
    ['https://store.steampowered.com/agecheck/app/1234560/'],
    ['https://steamcommunity.com/app/1234560'],
    // 没写协议头
    ['store.steampowered.com/app/1234560/Some_Game/']
  ])('Steam 商品页 %s', (href) => {
    expect(classifyPurchaseLink(href)).toEqual({ kind: 'steam', id: 1234560 })
  })

  it.each([
    [OFFICIAL_URL],
    // 带非 ASCII 路径的会社官网
    ['http://www.do-game.co.jp/r18/products/虜/'],
    ['https://ci-en.dlsite.com/creator/1234']
  ])('其它网址整条存下来 %s', (href) => {
    expect(classifyPurchaseLink(href)).toStrictEqual({
      kind: 'official',
      url: href
    })
  })

  it.each([
    // DLsite 的 BJ 编号: dlsite_code 只收 RJ / VJ
    ['dlsite', 'https://www.dlsite.com/books/work/=/product_id/BJ123456.html'],
    // DLsite 上不是商品页的地址
    [
      'dlsite',
      'https://www.dlsite.com/maniax/circle/profile/=/maker_id/RG11531.html'
    ],
    // Steam 上不是 app 的地址, 以及超出 int4 的编号
    ['steam', 'https://store.steampowered.com/bundle/1234/'],
    ['steam', 'https://store.steampowered.com/app/4294967296/']
  ] as const)(
    '%s 上认不出商品编号的地址: 整条存下来并标出来 %s',
    (onStore, href) => {
      expect(classifyPurchaseLink(href)).toEqual({
        kind: 'official',
        url: href,
        onStore
      })
    }
  )

  it('没写协议头却以域名开头的地址补上 https', () => {
    expect(classifyPurchaseLink('akabeesoft2.com/mamanaru/index.html')).toEqual(
      {
        kind: 'official',
        url: 'https://akabeesoft2.com/mamanaru/index.html'
      }
    )
  })

  it.each([
    ['デザイアダンジョン'],
    ['2023年09月15日'],
    ['javascript:alert(1)'],
    ['//example.com/game']
  ])('不是网址 %s', (href) => {
    expect(classifyPurchaseLink(href)).toEqual({ kind: 'invalid' })
  })

  it.each([[''], ['   ']])('地址没填 "%s"', (href) => {
    expect(classifyPurchaseLink(href)).toEqual({ kind: 'none' })
  })
})

describe('planPurchaseSections: 对账', () => {
  it.each([
    ['dlsite', DLSITE_URL, { dlsiteCode: 'RJ01405813' }],
    // 库里的编号大小写不同也算相同
    ['dlsite', DLSITE_URL, { dlsiteCode: 'rj01405813' }],
    ['steam', STEAM_URL, { steamId: 1234560 }]
  ] as const)('%s 与已存的编号相同: 只删段', (store, href, stored) => {
    const plan = migrated(
      planPurchaseSections(row(withSection(href), stored), FREE)
    )

    expect(plan.events).toEqual([{ type: 'same', store }])
    expect(plan.update).toEqual({})
    expect(plan.introduction).toBe(BODY)
  })

  it.each([
    [
      'dlsite',
      DLSITE_URL,
      { dlsiteCode: 'RJ000001' },
      'RJ000001',
      'RJ01405813'
    ],
    ['steam', STEAM_URL, { steamId: 42 }, '42', '1234560']
  ] as const)(
    '%s 与已存的编号不同: 保留已存的, 记下来',
    (store, href, stored, storedText, extracted) => {
      // 编号空闲与否不影响: 条目已经有值就不换
      const plan = migrated(
        planPurchaseSections(row(withSection(href), stored), FREE)
      )

      expect(plan.events).toEqual([
        { type: 'different', store, stored: storedText, extracted, link: href }
      ])
      expect(plan.update).toEqual({})
      expect(plan.introduction).toBe(BODY)
    }
  )

  it('条目没存, 编号空闲: 回填', () => {
    expect(
      migrated(planPurchaseSections(row(withSection(DLSITE_URL)), FREE))
    ).toMatchObject({
      events: [
        {
          type: 'filled',
          store: 'dlsite',
          extracted: 'RJ01405813',
          link: DLSITE_URL
        }
      ],
      update: { dlsiteCode: 'RJ01405813' },
      introduction: BODY
    })
    expect(
      migrated(planPurchaseSections(row(withSection(STEAM_URL)), FREE))
    ).toMatchObject({
      events: [
        {
          type: 'filled',
          store: 'steam',
          extracted: '1234560',
          link: STEAM_URL
        }
      ],
      update: { steamId: 1234560 }
    })
  })

  it('条目没存, 编号挂在别的条目上: 不保存, 段照删, 记下占用者', () => {
    const dlsite = migrated(
      planPurchaseSections(row(withSection(DLSITE_URL)), heldBy(77))
    )
    expect(dlsite.events).toEqual([
      {
        type: 'occupied',
        store: 'dlsite',
        extracted: 'RJ01405813',
        link: DLSITE_URL,
        occupiedBy: 77
      }
    ])
    expect(dlsite.update).toEqual({})
    expect(dlsite.introduction).toBe(BODY)

    const steam = migrated(
      planPurchaseSections(row(withSection(STEAM_URL)), heldBy(77))
    )
    expect(steam.events).toEqual([
      {
        type: 'occupied',
        store: 'steam',
        extracted: '1234560',
        link: STEAM_URL,
        occupiedBy: 77
      }
    ])
    expect(steam.update).toEqual({})
  })

  it('两个条目抢同一个空闲编号: 先到者得', () => {
    const table = createPurchaseClaimTable()
    table.hold(1, { dlsiteCode: 'rj000001', steamId: 42 })

    const first = migrated(
      planPurchaseSections(row(withSection(DLSITE_URL)), table.claims)
    )
    expect(first.update).toEqual({ dlsiteCode: 'RJ01405813' })
    table.hold(10, first.update)

    const second = migrated(
      planPurchaseSections(row(withSection(DLSITE_URL)), table.claims)
    )
    expect(second.update).toEqual({})
    expect(second.events).toMatchObject([{ type: 'occupied', occupiedBy: 10 }])

    // 开始时登记的编号按大写比
    expect(table.claims.dlsite('RJ000001')).toBe(1)
    expect(table.claims.steam(42)).toBe(1)
  })

  it('其它网址存进 official_link', () => {
    const plan = migrated(
      planPurchaseSections(row(withSection(OFFICIAL_URL)), FREE)
    )

    expect(plan.events).toEqual([
      { type: 'official', link: OFFICIAL_URL, saved: OFFICIAL_URL }
    ])
    expect(plan.update).toEqual({ officialLink: OFFICIAL_URL })
    expect(plan.introduction).toBe(BODY)
  })

  it('补过协议头的官方链接: 记录里是原样, 存的是补过的', () => {
    const plan = migrated(
      planPurchaseSections(
        row(withSection('akabeesoft2.com/mamanaru/index.html')),
        FREE
      )
    )

    expect(plan.events).toEqual([
      {
        type: 'official',
        link: 'akabeesoft2.com/mamanaru/index.html',
        saved: 'https://akabeesoft2.com/mamanaru/index.html'
      }
    ])
    expect(plan.update).toEqual({
      officialLink: 'https://akabeesoft2.com/mamanaru/index.html'
    })
  })

  it('DLsite / Steam 上认不出编号的地址: 存进 official_link 并带着标记', () => {
    const href = 'https://www.dlsite.com/books/work/=/product_id/BJ123456.html'
    const plan = migrated(planPurchaseSections(row(withSection(href)), FREE))

    expect(plan.events).toEqual([
      { type: 'official', link: href, saved: href, onStore: 'dlsite' }
    ])
    expect(plan.update).toEqual({ officialLink: href })
  })

  it('条目已经有官方链接: 多出来的不保存, 记下来', () => {
    const plan = migrated(
      planPurchaseSections(
        row(withSection(OFFICIAL_URL), {
          officialLink: 'https://example.com/kept'
        }),
        FREE
      )
    )

    expect(plan.events).toEqual([
      { type: 'extra', link: OFFICIAL_URL, kept: 'https://example.com/kept' }
    ])
    expect(plan.update).toEqual({})
    expect(plan.introduction).toBe(BODY)
  })

  it.each([
    ['地址为空', kunLink('')],
    ['裸的 href', `::kun-link{href text="${LINK_TEXT}"}`],
    ['没有 href', `::kun-link{text="${LINK_TEXT}"}`],
    ['旧模板', '{% link 点我前往购买,游戏官网可能需要代理打开, %}']
  ])('%s: 只删段', (_, line) => {
    const plan = migrated(
      planPurchaseSections(row(`${BODY}\n\n${section(line)}`), FREE)
    )

    expect(plan.events).toEqual([{ type: 'empty' }])
    expect(plan.update).toEqual({})
    expect(plan.introduction).toBe(BODY)
  })

  it.each([['デザイアダンジョン'], ['2023年09月15日']])(
    '地址不是网址 (%s): 删段, 原文进记录',
    (href) => {
      const plan = migrated(planPurchaseSections(row(withSection(href)), FREE))

      expect(plan.events).toEqual([{ type: 'invalid', link: href }])
      expect(plan.update).toEqual({})
      expect(plan.introduction).toBe(BODY)
    }
  )
})

describe('planPurchaseSections: 认段与删段', () => {
  it('CRLF 的简介: 段前的文字逐字节保留', () => {
    const body = '## 游戏介绍\r\n\r\n第一段介绍文字。\r\n\r\n第二段介绍文字。'
    const purchase = `## 支持正版\r\n\r\n${kunLink(DLSITE_URL)}`
    const plan = migrated(
      planPurchaseSections(row(`${body}\r\n\r\n${purchase}\r\n`), FREE)
    )

    expect(plan.introduction).toBe(body)
    expect(plan.removed).toEqual([`${purchase}\r\n`])
    expect(plan.update).toEqual({ dlsiteCode: 'RJ01405813' })
  })

  it('标题行尾的空格、标题后的多个空行都认', () => {
    const plan = migrated(
      planPurchaseSections(
        row(`${BODY}\n\n## 支持正版  \n\n\n\n${kunLink(DLSITE_URL)}\n\n`),
        FREE
      )
    )

    expect(plan.introduction).toBe(BODY)
    expect(plan.update).toEqual({ dlsiteCode: 'RJ01405813' })
  })

  it('段后还有别的标题: 只删这一段', () => {
    const tail = '## 游戏截图\n\n![截图](https://example.com/1.webp)\n'
    const plan = migrated(
      planPurchaseSections(
        row(`${BODY}\n\n${section(kunLink(OFFICIAL_URL))}\n\n${tail}`),
        FREE
      )
    )

    expect(plan.introduction).toBe(`${BODY}\n\n${tail.trimEnd()}`)
    expect(plan.removed).toEqual([`${section(kunLink(OFFICIAL_URL))}\n\n`])
  })

  it('同一个条目两段: 逐段对账, 都删掉', () => {
    const plan = migrated(
      planPurchaseSections(
        row(
          `${BODY}\n\n${section(kunLink(OFFICIAL_URL))}\n\n${section(kunLink(DLSITE_URL))}`,
          { dlsiteCode: 'RJ01405813' }
        ),
        FREE
      )
    )

    expect(plan.events).toEqual([
      { type: 'official', link: OFFICIAL_URL, saved: OFFICIAL_URL },
      { type: 'same', store: 'dlsite' }
    ])
    expect(plan.update).toEqual({ officialLink: OFFICIAL_URL })
    expect(plan.removed).toHaveLength(2)
    expect(plan.introduction).toBe(BODY)
  })

  it('同一个条目两段同类的链接: 先到者得', () => {
    const other =
      'https://www.dlsite.com/maniax/work/=/product_id/RJ000002.html'
    const plan = migrated(
      planPurchaseSections(
        row(
          `${BODY}\n\n${section(kunLink(DLSITE_URL))}\n\n${section(kunLink(other))}`
        ),
        FREE
      )
    )

    expect(plan.update).toEqual({ dlsiteCode: 'RJ01405813' })
    expect(plan.events).toMatchObject([
      { type: 'filled', extracted: 'RJ01405813' },
      { type: 'different', stored: 'RJ01405813', extracted: 'RJ000002' }
    ])
  })

  it('删段之后简介不足 10 个字符: 照常处理并标出来', () => {
    const plan = migrated(
      planPurchaseSections(
        row(`## 游戏介绍\n\n${section(kunLink(DLSITE_URL))}`),
        FREE
      )
    )

    expect(plan.introduction).toBe('## 游戏介绍')
    expect(plan.shortIntroduction).toBe(true)
    expect(
      migrated(planPurchaseSections(row(withSection(DLSITE_URL)), FREE))
        .shortIntroduction
    ).toBe(false)
  })

  it('删完之后正文里还提到「支持正版」: 标出来', () => {
    const body = `${BODY}\n\n喜欢的话请支持正版。`
    const plan = migrated(
      planPurchaseSections(
        row(`${body}\n\n${section(kunLink(DLSITE_URL))}`),
        FREE
      )
    )

    expect(plan.introduction).toBe(body)
    expect(plan.mentionLeft).toBe(true)
    expect(
      migrated(planPurchaseSections(row(withSection(DLSITE_URL)), FREE))
        .mentionLeft
    ).toBe(false)
  })

  it.each([
    [
      '只在正文里提到, 没有标题',
      `${BODY}\n\n为支持正版, 请通过原作 Steam 官方渠道购买。`,
      '没有「## 支持正版」标题'
    ],
    ['标题下没有内容', `${BODY}\n\n## 支持正版\n\n`, '标题下没有内容'],
    [
      // id 9882 / 10557 的形状: 引号没合上, href 把后面的正文吞了进去
      'href 跨了多行',
      `${BODY}\n\n## 支持正版\n\n::kun-link{href="https://example.com/game\n这一行正文被吞进了 href\n还有一行" text="${LINK_TEXT}"}`,
      '标题下不止一行内容'
    ],
    [
      '链接后面还有正文',
      `${withSection(DLSITE_URL)}\n\n购买后请支持作者。`,
      '标题下不止一行内容'
    ],
    [
      '那一行是普通文字',
      `${BODY}\n\n${section(DLSITE_URL)}`,
      '标题下的那一行不是 kun-link 短代码'
    ],
    [
      '那一行是别的短代码',
      `${BODY}\n\n${section('::kun-video{src="https://example.com/a.mp4"}')}`,
      '标题下的那一行不是 kun-link 短代码'
    ],
    [
      // 站点自己不认的 kun-link (协议不在白名单里) 发布出来是一行文字, 不是链接
      '站点不认的 kun-link',
      withSection('javascript:alert(1)'),
      '标题下的那一行不是 kun-link 短代码'
    ],
    [
      '旧模板里填了地址',
      `${BODY}\n\n${section('{% link 点我前往购买, https://example.com/game %}')}`,
      '标题下的那一行不是 kun-link 短代码'
    ]
  ])('认不出 (%s): 整条不动', (_, introduction, reason) => {
    expect(planPurchaseSections(row(introduction), FREE)).toEqual({
      kind: 'unrecognized',
      reason
    })
  })

  it('两段里有一段认不出: 整条不动', () => {
    expect(
      planPurchaseSections(
        row(
          `${BODY}\n\n${section(kunLink(DLSITE_URL))}\n\n${section('自己去官网买')}`
        ),
        FREE
      )
    ).toEqual({
      kind: 'unrecognized',
      reason: '标题下的那一行不是 kun-link 短代码'
    })
  })
})
