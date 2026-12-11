import * as z from 'zod'
import { lowQualityTags } from '~/lib/bgmDirtyTag'
import { kunServerEnv } from '~/config/env.server'
import { requestIntegrationJson } from './core'
import type { BangumiSnapshot } from '~/constants/externalSource'

// Bangumi 的唯一客户端 (T56): 编辑页抓取 (/api/edit/bangumi) 与会社抓取共用。原先有两份, 一份在路由里
// 内联、把所有非 2xx 报成「未找到」, 另一份没有超时、失败吞成空数组

const BANGUMI_API_BASE = 'https://api.bgm.tv'
const BANGUMI_USER_AGENT = 'touchgal/1.0 (https://www.touchgal.pro)'

// 导入策略 (decision-making/3.bangumi-tag-sync.md): 剔除低质量标签, 不按热度过滤。文档原定的
// count >= 10 自 3-22 改成编辑页抓取后就没再执行过 (D21-02), 站长 11-30 裁定不恢复, minCount 为 null
export interface BangumiTagPolicy {
  dirty: ReadonlySet<string>
  minCount: number | null
}

export const BANGUMI_TAG_POLICY: Readonly<BangumiTagPolicy> = Object.freeze({
  dirty: new Set(lowQualityTags),
  minCount: null
})

// infobox 里表示开发 / 发行方的键
const DEVELOPER_KEYS = new Set([
  '开发',
  '游戏开发商',
  '开发商',
  '发行',
  '发行商',
  '制作',
  '製作'
])

// 只声明读到的字段; infobox 的值有字符串与 [{ v }] 两种写法, 别的键的值不管长什么样都不该让
// 整次抓取失败, 所以值本身不在 schema 里约束, 由 extractDevelopers 按形状取
const bangumiSubjectSchema = z.looseObject({
  name: z.string().nullish(),
  name_cn: z.string().nullish(),
  date: z.string().nullish(),
  tags: z
    .array(z.looseObject({ name: z.string(), count: z.number().nullish() }))
    .nullish(),
  infobox: z
    .array(z.looseObject({ key: z.string(), value: z.unknown() }))
    .nullish()
})

type BangumiSubject = z.output<typeof bangumiSubjectSchema>

const splitByJapaneseSeparator = (name: string): string[] =>
  name
    .split('、')
    .map((s) => s.trim())
    .filter(Boolean)

export const extractDevelopers = (
  infobox: BangumiSubject['infobox']
): string[] => {
  const names: string[] = []
  for (const item of infobox ?? []) {
    if (!DEVELOPER_KEYS.has(item.key)) continue
    if (typeof item.value === 'string') {
      names.push(...splitByJapaneseSeparator(item.value))
    } else if (Array.isArray(item.value)) {
      for (const entry of item.value) {
        const v: unknown =
          typeof entry === 'object' && entry !== null && 'v' in entry
            ? entry.v
            : null
        if (typeof v === 'string' && v.trim()) {
          names.push(...splitByJapaneseSeparator(v))
        }
      }
    }
  }
  return [...new Set(names)]
}

export const toBangumiImportedTags = (
  tags: BangumiSubject['tags'],
  { dirty, minCount }: BangumiTagPolicy = BANGUMI_TAG_POLICY
): string[] => {
  return (tags ?? [])
    .filter((tag) => !dirty.has(tag.name))
    .filter((tag) => minCount === null || (tag.count ?? 0) >= minCount)
    .map((tag) => tag.name)
}

export const getBangumiSnapshot = async (
  subjectId: number
): Promise<BangumiSnapshot | null> => {
  // 令牌在调用时读 (空串与只有空白的值由 env-schema 的 bangumi 分组归一成 null)。没配就不带
  // Authorization: 空令牌发出去的 `Bearer ` 被 Bangumi 当成无效凭据回 401。匿名请求看不到
  // 非全年龄的条目, 它们与不存在的条目一样回 404, 所以没有令牌时 404 不当「未找到」,
  // 按凭据问题报 (misconfigured)
  const { token } = kunServerEnv.bangumi()
  const subject = await requestIntegrationJson({
    source: 'bangumi',
    ref: String(subjectId),
    url: `${BANGUMI_API_BASE}/v0/subjects/${subjectId}`,
    init: {
      headers: {
        'User-Agent': BANGUMI_USER_AGENT,
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    },
    schema: bangumiSubjectSchema,
    notFoundStatuses: token ? [404] : []
  })
  if (!subject) {
    return null
  }

  return {
    name: subject.name ?? '',
    nameCn: subject.name_cn ?? '',
    released: subject.date ?? '',
    tags: toBangumiImportedTags(subject.tags),
    developers: extractDevelopers(subject.infobox).map((name) => ({ name }))
  }
}
