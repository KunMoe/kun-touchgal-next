import { createHash } from 'crypto'
import { describe, expect, it } from 'vitest'
import {
  galgameEditFieldsFromRow,
  galgameEditFingerprint,
  normalizeGalgameEditInput,
  normalizeGalgameExternalIds
} from '../_editFields'
import type { GalgameEditFields } from '../_editFields'

const makeInput = () => ({
  name: '测试 Galgame',
  introduction: '这是一段足够长的游戏介绍文本',
  contentLimit: 'sfw',
  released: '2026-01-01',
  vndbId: 'v19658',
  vndbRelationId: 'r57171',
  bangumiId: '123456',
  steamId: '654321',
  dlsiteCode: 'RJ123456',
  officialLink: '',
  pvLink: '',
  alias: ['别名一', '别名二']
})

// 加 official_link 这一列之前的指纹: 10 个字段的位置数组
const fingerprintBeforeOfficialLink = (fields: GalgameEditFields) =>
  createHash('sha256')
    .update(
      JSON.stringify([
        fields.name,
        fields.introduction,
        fields.contentLimit,
        fields.released,
        fields.vndbId,
        fields.vndbRelationId,
        fields.bangumiId,
        fields.steamId,
        fields.dlsiteCode,
        fields.alias
      ])
    )
    .digest('hex')

const fingerprintOfInput = (input: ReturnType<typeof makeInput>) =>
  galgameEditFingerprint(normalizeGalgameEditInput(input))

// 一次保存落库之后再读出来的行: 写入用的就是规范化之后的值, 别名按写入顺序回读
const rowAfterSaving = (input: ReturnType<typeof makeInput>) => {
  const saved = normalizeGalgameEditInput(input)
  return {
    name: saved.name,
    introduction: saved.introduction,
    content_limit: saved.contentLimit,
    released: saved.released,
    vndb_id: saved.vndbId,
    vndb_relation_id: saved.vndbRelationId,
    bangumi_id: saved.bangumiId,
    steam_id: saved.steamId,
    dlsite_code: saved.dlsiteCode,
    official_link: saved.officialLink,
    pv_link: saved.pvLink,
    alias: saved.alias.map((name) => ({ name }))
  }
}

describe('normalizeGalgameExternalIds', () => {
  it('把提交值变成库里的值: 大小写、首尾空白、空值存 NULL、数字列存数字', () => {
    expect(
      normalizeGalgameExternalIds({
        vndbId: ' V19658 ',
        vndbRelationId: 'R57171',
        bangumiId: '123456',
        steamId: '',
        dlsiteCode: ' rj123456'
      })
    ).toEqual({
      vndbId: 'v19658',
      vndbRelationId: 'r57171',
      bangumiId: 123456,
      steamId: null,
      dlsiteCode: 'RJ123456'
    })
  })

  it('缺省与 null 都按未填处理', () => {
    expect(normalizeGalgameExternalIds({ vndbId: null })).toEqual({
      vndbId: null,
      vndbRelationId: null,
      bangumiId: null,
      steamId: null,
      dlsiteCode: null
    })
  })
})

describe('normalizeGalgameEditInput', () => {
  it('名字与介绍去掉首尾空白, 别名 trim 后去重并保持顺序', () => {
    const fields = normalizeGalgameEditInput({
      ...makeInput(),
      name: '  测试 Galgame ',
      introduction: '\n这是一段足够长的游戏介绍文本\n\n',
      alias: ['LOOPERS', ' ルーパーズ ', 'LOOPERS', '']
    })

    expect(fields.name).toBe('测试 Galgame')
    expect(fields.introduction).toBe('这是一段足够长的游戏介绍文本')
    expect(fields.alias).toEqual(['LOOPERS', 'ルーパーズ'])
  })

  it('官方链接去掉首尾空白, 空串与只有空白的存 NULL', () => {
    const linkOf = (officialLink: string) =>
      normalizeGalgameEditInput({ ...makeInput(), officialLink }).officialLink

    expect(linkOf(' https://example.com/game ')).toBe(
      'https://example.com/game'
    )
    expect(linkOf('')).toBeNull()
    expect(linkOf('   ')).toBeNull()
  })

  it('PV 视频链接去掉首尾空白, 空串与只有空白的存 NULL', () => {
    const linkOf = (pvLink: string) =>
      normalizeGalgameEditInput({ ...makeInput(), pvLink }).pvLink

    expect(linkOf(' https://example.com/pv.mp4 ')).toBe(
      'https://example.com/pv.mp4'
    )
    expect(linkOf('')).toBeNull()
    expect(linkOf('   ')).toBeNull()
  })
})

describe('galgameEditFingerprint', () => {
  it('是 64 位十六进制小写, 同样的字段得到同样的值', () => {
    const fingerprint = fingerprintOfInput(makeInput())

    expect(fingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(fingerprintOfInput(makeInput())).toBe(fingerprint)
  })

  it.each([
    ['name', { name: '另一个名字' }],
    ['introduction', { introduction: '这是另一段足够长的游戏介绍文本' }],
    ['contentLimit', { contentLimit: 'nsfw' }],
    ['released', { released: '2026-01-02' }],
    ['vndbId', { vndbId: 'v1' }],
    ['vndbRelationId', { vndbRelationId: '' }],
    ['bangumiId', { bangumiId: '1' }],
    ['steamId', { steamId: '' }],
    ['dlsiteCode', { dlsiteCode: 'VJ012345' }],
    ['officialLink', { officialLink: 'https://example.com/game' }],
    ['pvLink', { pvLink: 'https://example.com/pv.mp4' }],
    ['alias', { alias: ['别名一'] }]
  ])('%s 变了指纹就变', (_, changed) => {
    expect(fingerprintOfInput({ ...makeInput(), ...changed })).not.toBe(
      fingerprintOfInput(makeInput())
    )
  })

  it('别名的顺序是指纹的一部分', () => {
    expect(
      fingerprintOfInput({ ...makeInput(), alias: ['别名二', '别名一'] })
    ).not.toBe(fingerprintOfInput(makeInput()))
  })

  it('相邻字段的值挪到另一个字段里不会撞出同一个指纹', () => {
    expect(
      fingerprintOfInput({ ...makeInput(), name: 'a', introduction: 'b,c' })
    ).not.toBe(
      fingerprintOfInput({ ...makeInput(), name: 'a,b', introduction: 'c' })
    )
    expect(fingerprintOfInput({ ...makeInput(), alias: ['a', 'b'] })).not.toBe(
      fingerprintOfInput({ ...makeInput(), alias: ['a,b'] })
    )
  })

  it('只差首尾空白、外部 ID 大小写、别名重复的提交规范化后指纹相同', () => {
    expect(
      fingerprintOfInput({
        ...makeInput(),
        name: ' 测试 Galgame ',
        introduction: '  这是一段足够长的游戏介绍文本\n',
        vndbId: 'V19658',
        vndbRelationId: ' R57171',
        dlsiteCode: 'rj123456',
        alias: ['别名一', ' 别名二 ', '别名一']
      })
    ).toBe(fingerprintOfInput(makeInput()))
  })
})

// officialLink 是后加的字段。跨着那次发布开着的编辑页带的是旧指纹, 表单 store 又不持久化:
// 没有官方链接的条目指纹一变, 这些页面提交时全被判成冲突, 填了一半的内容只能丢掉
describe('加 official_link 之后的指纹', () => {
  it('没有官方链接的条目, 指纹与加这一列之前逐字节相同', () => {
    const fields = normalizeGalgameEditInput(makeInput())

    expect(fields.officialLink).toBeNull()
    expect(galgameEditFingerprint(fields)).toBe(
      fingerprintBeforeOfficialLink(fields)
    )
  })

  it('有官方链接的条目指纹不同于旧算法, 链接不同指纹也不同', () => {
    const withLink = (officialLink: string) =>
      normalizeGalgameEditInput({ ...makeInput(), officialLink })
    const fields = withLink('https://example.com/game')

    expect(galgameEditFingerprint(fields)).not.toBe(
      fingerprintBeforeOfficialLink(fields)
    )
    expect(galgameEditFingerprint(fields)).not.toBe(
      galgameEditFingerprint(withLink('https://example.com/other'))
    )
  })

  it('链接与末位的别名互不冒充: 值挪到别名里不会撞出同一个指纹', () => {
    expect(
      fingerprintOfInput({
        ...makeInput(),
        alias: ['别名一'],
        officialLink: 'https://example.com/game'
      })
    ).not.toBe(
      fingerprintOfInput({
        ...makeInput(),
        alias: ['别名一', 'https://example.com/game']
      })
    )
  })
})

// pvLink 是再后来加的字段, 与 officialLink 同样只在有值时进指纹
describe('加 pv_link 之后的指纹', () => {
  const fingerprintWith = (links: { officialLink?: string; pvLink?: string }) =>
    fingerprintOfInput({ ...makeInput(), ...links })

  it('没有 PV 链接的条目, 指纹与加这一列之前逐字节相同', () => {
    const fields = normalizeGalgameEditInput({
      ...makeInput(),
      officialLink: 'https://example.com/game'
    })

    expect(fields.pvLink).toBeNull()
    // 加 pv_link 之前的算法: 10 个字段, 有官方链接时追加在末尾
    expect(galgameEditFingerprint(fields)).toBe(
      createHash('sha256')
        .update(
          JSON.stringify([
            fields.name,
            fields.introduction,
            fields.contentLimit,
            fields.released,
            fields.vndbId,
            fields.vndbRelationId,
            fields.bangumiId,
            fields.steamId,
            fields.dlsiteCode,
            fields.alias,
            fields.officialLink
          ])
        )
        .digest('hex')
    )
    expect(fingerprintWith({})).toBe(
      fingerprintBeforeOfficialLink(normalizeGalgameEditInput(makeInput()))
    )
  })

  it('PV 链接不同指纹也不同', () => {
    expect(fingerprintWith({ pvLink: 'https://example.com/a.mp4' })).not.toBe(
      fingerprintWith({ pvLink: 'https://example.com/b.mp4' })
    )
  })

  it('同一个地址填在官方链接里与填在 PV 链接里, 指纹不同', () => {
    const link = 'https://example.com/same'

    expect(fingerprintWith({ officialLink: link })).not.toBe(
      fingerprintWith({ pvLink: link })
    )
  })
})

// 重试放行靠的是这条: 一次保存落库之后, 库里读出来的值与那次提交的规范化结果指纹相同
describe('库里的行与提交值的指纹', () => {
  it('保存之后回读的行与那次提交的指纹相同', () => {
    const input = {
      ...makeInput(),
      name: ' 测试 Galgame ',
      vndbId: 'V19658',
      steamId: '',
      officialLink: ' https://example.com/game ',
      pvLink: ' https://example.com/pv.mp4 ',
      alias: ['别名一', '别名一', ' 别名二']
    }

    expect(
      galgameEditFingerprint(galgameEditFieldsFromRow(rowAfterSaving(input)))
    ).toBe(fingerprintOfInput(input))
  })

  it('库里的值原样进指纹: 历史数据里首尾带空白的名字与去掉空白的提交不相同', () => {
    const row = { ...rowAfterSaving(makeInput()), name: ' 测试 Galgame' }

    expect(galgameEditFingerprint(galgameEditFieldsFromRow(row))).not.toBe(
      fingerprintOfInput(makeInput())
    )
  })
})
