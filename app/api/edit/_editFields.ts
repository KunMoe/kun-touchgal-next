import { createHash } from 'crypto'
import { kunModels, kunRequired } from '~/prisma/builder'
import { normalizeExternalId } from '~/utils/normalizeExternalId'
import { normalizeStringArray } from '~/utils/normalizeStringArray'
import type { KunRowOf } from '~/prisma/builder'

// 一次编辑能改到的字段, 取值与库里存的一模一样。提交值怎样变成库里的值只在本文件定一次:
// 建档、编辑的预检与写入、编辑基线的指纹都从这里取, 各写一份的话, 读基线时与提交时算出的
// 指纹对不上, 没人改过的条目也会报冲突
export interface GalgameEditFields {
  name: string
  introduction: string
  contentLimit: string
  released: string
  vndbId: string | null
  vndbRelationId: string | null
  bangumiId: number | null
  steamId: number | null
  dlsiteCode: string | null
  officialLink: string | null
  pvLink: string | null
  // 顺序有含义 (第一个别名进详情页的 SEO 信息): 按 game_alias.id 升序, 即写入时的顺序
  alias: string[]
}

interface GalgameExternalIdInput {
  vndbId?: string | null
  vndbRelationId?: string | null
  bangumiId?: string | null
  steamId?: string | null
  dlsiteCode?: string | null
}

interface GalgameEditInput extends GalgameExternalIdInput {
  name: string
  introduction: string
  contentLimit: string
  released: string
  officialLink: string
  pvLink: string
  alias: readonly string[]
}

// bangumi_id / steam_id 是 Int 列: 空串存 NULL, 其余按数字存
const toIntColumn = (value: string) => (value ? Number(value) : null)

export const normalizeGalgameExternalIds = (input: GalgameExternalIdInput) => ({
  vndbId: normalizeExternalId('vndb', input.vndbId) || null,
  vndbRelationId:
    normalizeExternalId('vndbRelation', input.vndbRelationId) || null,
  bangumiId: toIntColumn(normalizeExternalId('bangumi', input.bangumiId)),
  steamId: toIntColumn(normalizeExternalId('steam', input.steamId)),
  dlsiteCode: normalizeExternalId('dlsite', input.dlsiteCode) || null
})

// official_link 是可空列: 空串 (含只有空白的) 存 NULL
export const normalizeOfficialLink = (value: string) => value.trim() || null

// pv_link 同上
export const normalizePvLink = (value: string) => value.trim() || null

export const normalizeGalgameEditInput = (
  input: GalgameEditInput
): GalgameEditFields => ({
  name: input.name.trim(),
  introduction: input.introduction.trim(),
  contentLimit: input.contentLimit,
  released: input.released,
  ...normalizeGalgameExternalIds(input),
  officialLink: normalizeOfficialLink(input.officialLink),
  pvLink: normalizePvLink(input.pvLink),
  // game_alias 无 (game_id, name) 唯一约束, 库层挡不住批内重复, 在这里去重
  alias: normalizeStringArray(input.alias)
})

// 读这些字段一律用这一份 select: 别名的顺序是指纹的一部分, 少了 orderBy 两次读到的顺序
// 可以不同
const EDIT_COLUMNS = [
  'name',
  'introduction',
  'content_limit',
  'released',
  'vndb_id',
  'vndb_relation_id',
  'bangumi_id',
  'steam_id',
  'dlsite_code',
  'official_link',
  'pv_link'
] as const

const aliasNamesInOrder = kunModels.game_alias.fragment((aliases) =>
  aliases.select('name').orderBy((alias) => alias.id.asc())
)

export const GALGAME_EDIT_SELECT = kunModels.game.fragment((games) =>
  games.select(...EDIT_COLUMNS).include('alias', aliasNamesInOrder)
)

// 重新编辑表单的初值: 参与指纹的字段之外, 再带上两个 id、现在的封面、现存的标签与现有的截图。
// 截图与 server/storage/gameScreenshot.ts 的 listGameScreenshots 同一份字段与顺序; 封面与截图都不进指纹
export const GALGAME_REWRITE_SELECT = kunModels.game.fragment((games) =>
  games
    .select('id', 'unique_id', 'banner', ...EDIT_COLUMNS)
    .include('alias', aliasNamesInOrder)
    .include('tag', (links) =>
      links
        .select('id')
        .include('tag', (tag) => kunRequired(tag.select('id', 'name')))
        .orderBy((link) => link.id.asc())
    )
    .include('screenshot', (screenshots) =>
      screenshots
        .select('id', 'url')
        .orderBy((screenshot) => screenshot.id.asc())
    )
)

type GalgameEditRow = KunRowOf<typeof GALGAME_EDIT_SELECT>

// 库里的值原样取出, 不再规范化: 历史数据里没按现行规则存的值 (首尾带空白的名字) 也要
// 如实进指纹, 「库里是不是这次提交的值」才判断得准
export const galgameEditFieldsFromRow = (
  row: GalgameEditRow
): GalgameEditFields => ({
  name: row.name,
  introduction: row.introduction,
  contentLimit: row.content_limit,
  released: row.released,
  vndbId: row.vndb_id,
  vndbRelationId: row.vndb_relation_id,
  bangumiId: row.bangumi_id,
  steamId: row.steam_id,
  dlsiteCode: row.dlsite_code,
  officialLink: row.official_link,
  pvLink: row.pv_link,
  alias: row.alias.map((alias) => alias.name)
})

// 编辑的并发令牌: 表单打开时读一次、提交时带回, 服务端在 game 行锁下与当前值比。
// 不用 game.updated: 它是 @updatedAt, 下载计数等无关写入也会推进。
// officialLink 是后加的字段, 只在有值时追加在末尾: 没有官方链接的行, 指纹与加这一列之前的 10 元
// 数组逐字节相同, 跨着那次发布开着的编辑页按旧指纹提交不会被判成冲突 (表单 store 不持久化,
// 判冲突就是让人刷新、丢掉填了一半的内容)。多一个元素的数组与 10 元数组的 JSON 不会相同。
// pvLink 是再后来加的, 同样只在有值时追加; 包成对象, 与它前面那个可有可无的 officialLink (裸字符串)
// 分得开: 只有其中一个有值的两种行, 指纹不会相同
export const galgameEditFingerprint = (fields: GalgameEditFields): string =>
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
        ...(fields.officialLink === null ? [] : [fields.officialLink]),
        ...(fields.pvLink === null ? [] : [{ pvLink: fields.pvLink }])
      ])
    )
    .digest('hex')
