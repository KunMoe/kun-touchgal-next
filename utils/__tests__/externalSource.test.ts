import { describe, expect, it } from 'vitest'
import {
  collectExternalTerms,
  externalTermsFromFields,
  normalizeExternalName,
  removeExternalTerm
} from '~/utils/externalSource'
import type { ExternalFieldsShape } from '~/constants/externalSource'

const base: ExternalFieldsShape = {
  dlsiteCircleName: '',
  dlsiteCircleLink: '',
  vndbTags: [],
  vndbDevelopers: [],
  bangumiTags: [],
  bangumiDevelopers: [],
  steamTags: [],
  steamDevelopers: [],
  dlsiteTags: []
}

const fields = (overrides: Partial<ExternalFieldsShape>) => ({
  ...base,
  ...overrides
})

const collect = (overrides: Partial<ExternalFieldsShape>) =>
  collectExternalTerms(externalTermsFromFields(fields(overrides)))

const remove = (
  data: ExternalFieldsShape,
  kind: 'tag' | 'company',
  name: string
) => ({ ...data, ...removeExternalTerm(data, kind, name) })

describe('collectExternalTerms', () => {
  it('同名标签记在先出现的来源名下 (vndb → bangumi → steam → dlsite), 与对象的键序无关', () => {
    // 键序与优先级相反: 优先级只由 EXTERNAL_SOURCES 定, 不由对象的键序定
    const result = collectExternalTerms({
      dlsite: { tags: ['纯爱', 'D'], developers: [] },
      steam: { tags: ['C', '纯爱'], developers: [] },
      bangumi: { tags: ['B'], developers: [] },
      vndb: { tags: ['A', '纯爱'], developers: [] }
    })

    expect(result.tags).toEqual([
      { name: 'A', source: 'vndb' },
      { name: '纯爱', source: 'vndb' },
      { name: 'B', source: 'bangumi' },
      { name: 'C', source: 'steam' },
      { name: 'D', source: 'dlsite' }
    ])
  })

  it('会社去首尾空白后去重; 官网取第一个给出官网的来源, DLsite 社团页是社团的官网', () => {
    const result = collectExternalTerms({
      vndb: { tags: [], developers: [{ name: 'Key' }, { name: '  ' }] },
      steam: {
        tags: [],
        developers: [
          { name: ' Key ', website: 'https://steam.example/key' },
          { name: 'Navel', website: 'https://steam.example/navel' }
        ]
      },
      dlsite: {
        tags: [],
        developers: [{ name: 'Key', website: 'https://dlsite.example/key' }]
      }
    })

    expect(result.companies).toEqual([
      { name: 'Key', source: 'vndb', websites: ['https://steam.example/key'] },
      {
        name: 'Navel',
        source: 'steam',
        websites: ['https://steam.example/navel']
      }
    ])
  })

  it('9 个字段按登记表归到各来源: DLsite 社团名与链接成一个带官网的会社, 没有社团名就没有', () => {
    expect(
      collect({
        vndbDevelopers: ['A'],
        dlsiteCircleName: ' 社团 ',
        dlsiteCircleLink: ' https://example.com '
      }).companies
    ).toEqual([
      { name: 'A', source: 'vndb', websites: [] },
      { name: '社团', source: 'dlsite', websites: ['https://example.com'] }
    ])
    expect(
      collect({ dlsiteCircleName: '  ', dlsiteCircleLink: 'https://x' })
        .companies
    ).toEqual([])
  })

  // 编辑页的 chip 与入库的行由同一个函数产生, 一个 chip 就是一个待建 / 待关联的名字。原先编辑页按
  // 去空白后的名字展示 1 个 chip, 服务端却按原串建 3 行 (含纯空白名)。站长 11-30 裁定: 去首尾空白,
  // 空的丢弃, 标签与会社一样
  it('标签与会社都按去首尾空白后的名字去重, 入库的就是去空白后的名字, 纯空白的丢弃', () => {
    const result = collect({
      vndbTags: ['纯爱 ', ''],
      bangumiTags: ['纯爱'],
      steamTags: ['  ', ' 治愈'],
      vndbDevelopers: ['Key '],
      bangumiDevelopers: ['Key', '   ']
    })

    expect(result.tags).toEqual([
      { name: '纯爱', source: 'vndb' },
      { name: '治愈', source: 'steam' }
    ])
    expect(result.companies.map((company) => company.name)).toEqual(['Key'])
    expect(normalizeExternalName('')).toBeNull()
    expect(normalizeExternalName(' \t ')).toBeNull()
    expect(normalizeExternalName(' 纯爱 ')).toBe('纯爱')
  })
})

describe('removeExternalTerm', () => {
  it('标签: 从所有来源剔除同名项, 其余保持原顺序, 不动会社', () => {
    const result = remove(
      fields({
        vndbTags: ['A', '纯爱', 'B'],
        bangumiTags: ['纯爱'],
        steamTags: ['C', '纯爱'],
        dlsiteTags: ['纯爱', 'D'],
        vndbDevelopers: ['纯爱']
      }),
      'tag',
      '纯爱'
    )

    expect(result.vndbTags).toEqual(['A', 'B'])
    expect(result.bangumiTags).toEqual([])
    expect(result.steamTags).toEqual(['C'])
    expect(result.dlsiteTags).toEqual(['D'])
    expect(result.vndbDevelopers).toEqual(['纯爱'])
  })

  it('标签与 chip 用同一个去重键: 去空白后同名的一起删掉, 不会换个来源重新冒出来', () => {
    const data = fields({ vndbTags: ['纯爱 ', 'A'], steamTags: ['纯爱'] })

    const result = remove(data, 'tag', '纯爱')

    expect(result.vndbTags).toEqual(['A'])
    expect(result.steamTags).toEqual([])
    expect(collect(result).tags.map((tag) => tag.name)).toEqual(['A'])
  })

  it('会社: 去空白后同名的都剔除, 同名的 DLsite 社团连同链接一起清空, 不动标签', () => {
    const result = remove(
      fields({
        vndbDevelopers: ['Key', 'A'],
        bangumiDevelopers: [' Key '],
        steamDevelopers: ['Key', 'B'],
        dlsiteCircleName: 'Key ',
        dlsiteCircleLink:
          'https://www.dlsite.com/maniax/circle/profile/=/maker_id/RG00000.html',
        vndbTags: ['Key']
      }),
      'company',
      'Key'
    )

    expect(result.vndbDevelopers).toEqual(['A'])
    expect(result.bangumiDevelopers).toEqual([])
    expect(result.steamDevelopers).toEqual(['B'])
    expect(result.dlsiteCircleName).toBe('')
    expect(result.dlsiteCircleLink).toBe('')
    expect(result.vndbTags).toEqual(['Key'])
  })

  it('DLsite 社团不同名时保留社团及其链接, 也不出现在返回的改动里', () => {
    const data = fields({
      vndbDevelopers: ['Key'],
      dlsiteCircleName: '社团',
      dlsiteCircleLink: 'https://example.com'
    })

    const patch = removeExternalTerm(data, 'company', 'Key')

    expect(patch).toEqual({
      vndbDevelopers: [],
      bangumiDevelopers: [],
      steamDevelopers: []
    })
  })
})
