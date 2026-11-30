import {
  EXTERNAL_SOURCES,
  EXTERNAL_SOURCE_META
} from '~/constants/externalSource'
import type {
  ExternalDeveloper,
  ExternalFieldsShape,
  ExternalSource,
  ExternalSourceMeta
} from '~/constants/externalSource'

// 跨来源规则的唯一实现 (T56): 导入优先级、按名字去重、官网取首见。编辑页的 chip、入库的行与会社抓取
// 都由 collectExternalTerms 产生, 删 chip 用 removeExternalTerm。原先这几条规则在 7 个文件里手写成
// 9 张按字段名枚举的表 (漏写一项照样编译得过), 而且编辑页按去空白后的名字去重展示、服务端按原串
// 入库, 一个 chip 会对应好几个待建的名字。前后端共用的纯函数

export type ExternalTermKind = 'tag' | 'company'

// 外部名字的去重键, null 表示丢弃。待站长裁定 (T56 第 2 点): 去重键是否去首尾空白、纯空白的名字是否
// 丢弃。裁定之前沿用入库的既有语义: 标签按原串、只丢空串 (外部标签不去空白是 tag-length-107-cap
// 的裁定), 会社去首尾空白后丢空 (ensureCompanies 同样)。裁定后只改这里
export const normalizeExternalName = (
  kind: ExternalTermKind,
  name: string
): string | null => {
  const key = kind === 'tag' ? name : name.trim()
  return key === '' ? null : key
}

export interface ExternalSourceTerms {
  tags: readonly string[]
  developers: readonly ExternalDeveloper[]
}

export type ExternalTermsBySource = Partial<
  Record<ExternalSource, ExternalSourceTerms>
>

const developersFromFields = (
  data: ExternalFieldsShape,
  developers: ExternalSourceMeta['developers']
): ExternalDeveloper[] => {
  if (developers.kind === 'list') {
    return data[developers.field].map((name) => ({ name }))
  }
  const name = data[developers.nameField]
  const website = data[developers.linkField].trim()
  return name.trim() ? [{ name, ...(website ? { website } : {}) }] : []
}

// 编辑表单 / 提交里按来源分开的 9 个字段, 按登记表归到各来源名下
export const externalTermsFromFields = (
  data: ExternalFieldsShape
): ExternalTermsBySource => {
  const bySource: ExternalTermsBySource = {}
  for (const source of EXTERNAL_SOURCES) {
    const meta = EXTERNAL_SOURCE_META[source]
    bySource[source] = {
      tags: data[meta.tagsField],
      developers: developersFromFields(data, meta.developers)
    }
  }
  return bySource
}

export interface CollectedExternalTerms {
  tags: { name: string; source: ExternalSource }[]
  companies: { name: string; source: ExternalSource; websites: string[] }[]
}

// 按 EXTERNAL_SOURCES 的顺序遍历 (不用 Object.keys: 优先级只由它定): 同名的标签与会社记在先出现的
// 来源名下; 会社的官网取第一个给出官网的来源
export const collectExternalTerms = (
  bySource: ExternalTermsBySource
): CollectedExternalTerms => {
  const tags = new Map<string, CollectedExternalTerms['tags'][number]>()
  const companies = new Map<
    string,
    CollectedExternalTerms['companies'][number]
  >()

  for (const source of EXTERNAL_SOURCES) {
    const terms = bySource[source]
    if (!terms) {
      continue
    }
    for (const raw of terms.tags) {
      const name = normalizeExternalName('tag', raw)
      if (name !== null && !tags.has(name)) {
        tags.set(name, { name, source })
      }
    }
    for (const developer of terms.developers) {
      const name = normalizeExternalName('company', developer.name)
      if (name === null) {
        continue
      }
      const website = developer.website?.trim()
      const existing = companies.get(name)
      if (!existing) {
        companies.set(name, {
          name,
          source,
          websites: website ? [website] : []
        })
      } else if (!existing.websites.length && website) {
        existing.websites.push(website)
      }
    }
  }

  return { tags: [...tags.values()], companies: [...companies.values()] }
}

// ensureCompanies 新建会社时写入的官网
export const officialWebsitesByName = (
  companies: CollectedExternalTerms['companies']
) =>
  new Map(
    companies.flatMap((company) =>
      company.websites.length ? [[company.name, company.websites] as const] : []
    )
  )

// 按名字从所有来源剔除 (与 collectExternalTerms 同一个去重键), 否则同名项会以下一个来源的身份重新
// 出现并照常提交。删掉 DLsite 社团时连同链接一起清空 (链接只用作新建会社的官网)。只返回这一类
// (标签或会社) 的字段, 交给表单的 update 合并
export const removeExternalTerm = (
  data: ExternalFieldsShape,
  kind: ExternalTermKind,
  name: string
): Partial<ExternalFieldsShape> => {
  const target = normalizeExternalName(kind, name)
  const keep = (candidate: string) =>
    normalizeExternalName(kind, candidate) !== target
  const patch: Partial<ExternalFieldsShape> = {}

  for (const source of EXTERNAL_SOURCES) {
    const meta = EXTERNAL_SOURCE_META[source]
    if (kind === 'tag') {
      patch[meta.tagsField] = data[meta.tagsField].filter(keep)
      continue
    }
    const { developers } = meta
    if (developers.kind === 'list') {
      patch[developers.field] = data[developers.field].filter(keep)
    } else if (!keep(data[developers.nameField])) {
      patch[developers.nameField] = ''
      patch[developers.linkField] = ''
    }
  }
  return patch
}
