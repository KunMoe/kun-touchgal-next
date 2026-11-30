import * as z from 'zod'
import { TAG_MAP } from '~/lib/tagMap'
import { requestIntegrationJson } from './core'
import type {
  ExternalDeveloper,
  VndbSnapshot
} from '~/constants/externalSource'

// VNDB (经自建的 kana 代理) 的唯一客户端 (T56): 编辑页的 VN 与 Release 抓取、会社抓取共用。
// 开发商与标签的筛选原先在编辑页抓取与会社抓取里各写一份

const VNDB_API_BASE = 'https://vndbapi.arnebiae.com/kana'

const VNDB_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8,zh-CN;q=0.7,zh;q=0.6'
}

// 导入策略 (decision-making/1.vndb-tag-sync.md)。开发商只认这三种制作方类型: co=公司、
// ng=同人团体、in=个人
export const VNDB_DEVELOPER_TYPES: ReadonlySet<string> = new Set([
  'co',
  'ng',
  'in'
])

// 只读这几列; VNDB 的 released 可以是 null 或 'TBA'
const VNDB_VN_FIELDS =
  'title, titles.lang, titles.title, aliases, released, tags{name,spoiler,lie,category}, developers{name,type}'

const vndbVnSchema = z.looseObject({
  results: z.array(
    z.looseObject({
      title: z.string(),
      titles: z.array(z.looseObject({ lang: z.string(), title: z.string() })),
      aliases: z.array(z.string()),
      released: z.string().nullish(),
      tags: z
        .array(
          z.looseObject({
            name: z.string(),
            spoiler: z.number(),
            lie: z.boolean(),
            category: z.string()
          })
        )
        .nullish(),
      developers: z
        .array(
          z.looseObject({
            name: z.string().nullish(),
            type: z.string().nullish()
          })
        )
        .nullish()
    })
  )
})

type VndbVn = z.output<typeof vndbVnSchema>['results'][number]

const unique = (names: string[]) => [...new Set(names)]

// 不剧透、不是谎言标签、属于内容或技术类; 英文名经 TAG_MAP 换成中文名
export const toVndbImportedTags = (tags: VndbVn['tags']): string[] =>
  unique(
    (tags ?? [])
      .filter(
        (tag) =>
          !tag.lie &&
          tag.spoiler === 0 &&
          (tag.category === 'cont' || tag.category === 'tech')
      )
      .map((tag) => TAG_MAP[tag.name] || tag.name)
  )

export const toVndbDevelopers = (
  developers: VndbVn['developers']
): ExternalDeveloper[] =>
  unique(
    (developers ?? []).flatMap((developer) =>
      developer.name && VNDB_DEVELOPER_TYPES.has(developer.type ?? '')
        ? [developer.name]
        : []
    )
  ).map((name) => ({ name }))

// 日文标题在前, 其次是主标题、其余语言的标题与别名 (编辑页按这个顺序并入别名)
const allTitles = (vn: VndbVn) => {
  const jaTitle = vn.titles.find((t) => t.lang === 'ja')?.title
  return [
    ...(jaTitle ? [jaTitle] : []),
    vn.title,
    ...vn.titles.filter((t) => t.lang !== 'ja').map((t) => t.title),
    ...vn.aliases
  ]
}

const postVndb = <S extends z.ZodType>(
  endpoint: 'vn' | 'release',
  id: string,
  fields: string,
  schema: S
) =>
  requestIntegrationJson({
    source: 'vndb',
    ref: id,
    url: `${VNDB_API_BASE}/${endpoint}`,
    init: {
      method: 'POST',
      headers: VNDB_HEADERS,
      body: JSON.stringify({ filters: ['id', '=', id], fields, results: 1 })
    },
    schema,
    // 查无此条是 200 加空结果; 404 只能是地址不对
    notFoundStatuses: []
  })

export const getVndbSnapshot = async (
  vndbId: string
): Promise<VndbSnapshot | null> => {
  const data = await postVndb('vn', vndbId, VNDB_VN_FIELDS, vndbVnSchema)
  const vn = data?.results[0]
  if (!vn) {
    return null
  }
  return {
    titles: allTitles(vn),
    released: vn.released ?? '',
    tags: toVndbImportedTags(vn.tags),
    developers: toVndbDevelopers(vn.developers)
  }
}

const vndbReleaseSchema = z.looseObject({
  results: z.array(
    z.looseObject({
      title: z.string().nullish(),
      alttitle: z.string().nullish(),
      released: z.string().nullish(),
      vns: z.array(z.looseObject({ id: z.string() })).nullish()
    })
  )
})

export interface VndbRelease {
  // Release 所属的第一个 VN; 没有关联 VN 时为 null
  vndbId: string | null
  titles: string[]
  released: string
}

export const getVndbRelease = async (
  relationId: string
): Promise<VndbRelease | null> => {
  const data = await postVndb(
    'release',
    relationId,
    'id, title, alttitle, released, vns.id',
    vndbReleaseSchema
  )
  const release = data?.results[0]
  if (!release) {
    return null
  }
  return {
    vndbId: release.vns?.[0]?.id.toLowerCase() ?? null,
    titles: unique(
      [release.title, release.alttitle].filter(
        (title): title is string => !!title
      )
    ),
    released: release.released ?? ''
  }
}
