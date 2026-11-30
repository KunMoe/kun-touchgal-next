// 外部元数据来源 (T56) 的共用定义: 服务端适配器 (server/integrations/) 产出、抓取路由下发、
// 编辑页并入表单都用这里的类型。只有类型与常量, 客户端可以导入

// 导入优先级: 跨来源同名的标签与会社以先出现的来源为准。取值与 patch_tag.source 一致。
// 不要拿它当外部 ID 查重的顺序: app/api/edit/update.ts 的 vndb → dlsite → bangumi → steam
// 是另一条已裁定的顺序
export const EXTERNAL_SOURCES = ['vndb', 'bangumi', 'steam', 'dlsite'] as const

export type ExternalSource = (typeof EXTERNAL_SOURCES)[number]

export const isExternalSource = (value: unknown): value is ExternalSource =>
  (EXTERNAL_SOURCES as readonly unknown[]).includes(value)

// 每个来源的登记表: 漏登一个来源就编译不过
export const EXTERNAL_SOURCE_META = {
  vndb: { label: 'VNDB' },
  bangumi: { label: 'Bangumi' },
  steam: { label: 'Steam' },
  dlsite: { label: 'DLsite' }
} as const satisfies Record<ExternalSource, { label: string }>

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
