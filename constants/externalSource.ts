// 外部元数据来源 (T56) 的共用定义: 服务端适配器 (server/integrations/) 产出、抓取路由下发、
// 编辑页并入表单都用这里的类型。只有类型与常量, 客户端可以导入

// 导入优先级: 跨来源同名的标签与会社以先出现的来源为准。取值与 patch_tag.source 一致。
// 不要拿它当外部 ID 查重的顺序: app/api/edit/update.ts 的 vndb → dlsite → bangumi → steam
// 是另一条已裁定的顺序
export const EXTERNAL_SOURCES = ['vndb', 'bangumi', 'steam', 'dlsite'] as const

export type ExternalSource = (typeof EXTERNAL_SOURCES)[number]

export const isExternalSource = (value: unknown): value is ExternalSource =>
  (EXTERNAL_SOURCES as readonly unknown[]).includes(value)

// 编辑表单与 POST / PUT /api/edit 里按来源分开的 9 个字段 (改成按来源的映射是暂缓的线协议重塑,
// 见 T56 暂缓项 a)。DLsite 的会社是社团, 名字与链接各一个字段
export interface ExternalFieldsShape {
  vndbTags: string[]
  vndbDevelopers: string[]
  bangumiTags: string[]
  bangumiDevelopers: string[]
  steamTags: string[]
  steamDevelopers: string[]
  dlsiteTags: string[]
  dlsiteCircleName: string
  dlsiteCircleLink: string
}

type FieldOf<T> = {
  [K in keyof ExternalFieldsShape]: ExternalFieldsShape[K] extends T ? K : never
}[keyof ExternalFieldsShape]

export interface ExternalSourceMeta {
  label: string
  // 编辑页外部标签 chip 的颜色
  color: 'primary' | 'secondary' | 'success' | 'warning'
  tagsField: FieldOf<string[]>
  developers:
    | { kind: 'list'; field: FieldOf<string[]> }
    | { kind: 'circle'; nameField: FieldOf<string>; linkField: FieldOf<string> }
}

// 每个来源的登记表: 漏登一个来源就编译不过。跨来源的规则 (utils/externalSource.ts) 只经它找字段,
// 不再按字段名逐个手写
export const EXTERNAL_SOURCE_META = {
  vndb: {
    label: 'VNDB',
    color: 'secondary',
    tagsField: 'vndbTags',
    developers: { kind: 'list', field: 'vndbDevelopers' }
  },
  bangumi: {
    label: 'Bangumi',
    color: 'success',
    tagsField: 'bangumiTags',
    developers: { kind: 'list', field: 'bangumiDevelopers' }
  },
  steam: {
    label: 'Steam',
    color: 'warning',
    tagsField: 'steamTags',
    developers: { kind: 'list', field: 'steamDevelopers' }
  },
  dlsite: {
    label: 'DLsite',
    color: 'primary',
    tagsField: 'dlsiteTags',
    developers: {
      kind: 'circle',
      nameField: 'dlsiteCircleName',
      linkField: 'dlsiteCircleLink'
    }
  }
} as const satisfies Record<ExternalSource, ExternalSourceMeta>

// website 只在来源给出官网时有 (Steam 的开发商链接、DLsite 的社团链接)
export interface ExternalDeveloper {
  name: string
  website?: string
}

// 各来源都有、并按各自的导入策略筛过的部分: 编辑页抓取与会社抓取两条管线都从这里取
export interface ExternalTerms {
  // 上游没给时为空串
  released: string
  tags: string[]
  developers: ExternalDeveloper[]
}

export interface BangumiSnapshot extends ExternalTerms {
  name: string
  nameCn: string
}

export interface VndbSnapshot extends ExternalTerms {
  // 日文标题在前, 其次是主标题、其余语言的标题与别名
  titles: string[]
}

export interface SteamSnapshot extends ExternalTerms {
  // 上游偶尔给 null (appdetails 的返回键与请求的 appid 不一致时); 抓取路由据此拒绝, 会社抓取照用开发商
  name: string | null
  aliases: {
    english?: string
    japanese?: string
    tchinese?: string
  }
}

export interface DlsiteSnapshot extends ExternalTerms {
  titleDefault: string
  titleJp: string
  titleEn: string
}
