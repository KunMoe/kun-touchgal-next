import { kunModels } from '~/prisma/builder'
import { kunList } from '~/server/db/lists'
import { toKunIsoDate } from '~/utils/isoDate'
import type { KunRowOf } from '~/prisma/builder'

// TODO: type
// type SelectFieldKey = Exclude<keyof GalgameCard, '_count'> & {
//   select: {
//     favorite_by: boolean
//     resource: boolean
//     comment: boolean
//   }
// }

export const GameRefSelectField = kunModels.game.fragment((games) =>
  games.select('unique_id', 'name')
)

const CARD_COLUMNS = [
  'id',
  'unique_id',
  'name',
  'banner',
  'view',
  'download',
  'type',
  'language',
  'platform',
  'created',
  'favorite_count',
  'resource_count',
  'comment_count'
] as const

export const GalgameCardSelectField = kunModels.game.fragment((games) =>
  games
    .select(...CARD_COLUMNS)
    .include('rating_stat', (stats) => stats.select('avg_overall'))
)

// 卡片字段之外多带分级: 资源详情页据它决定要不要拦未登录的访客
export const GalgameCardWithLimitSelectField = kunModels.game.fragment(
  (games) =>
    games
      .select(...CARD_COLUMNS, 'content_limit')
      .include('rating_stat', (stats) => stats.select('avg_overall'))
)

type GalgameCardCountShape = {
  favorite_folder: number
  resource: number
  comment: number
}

interface GalgameCardCounters {
  favorite_count: number
  resource_count: number
  comment_count: number
}

export const toGalgameCardCount = (
  row: GalgameCardCounters
): GalgameCardCountShape => ({
  favorite_folder: row.favorite_count,
  resource: row.resource_count,
  comment: row.comment_count
})

type GalgameCardRow = KunRowOf<typeof GalgameCardSelectField>

// 逐字段映射, 勿改回展开行: 展开会把 unique_id / rating_stat 以及日后加进
// select 的字段 (如 content_limit) 静默带进 HTML 与公开 API
export const toGalgameCard = (row: GalgameCardRow): GalgameCard => ({
  id: row.id,
  uniqueId: row.unique_id,
  name: row.name,
  banner: row.banner,
  view: row.view,
  download: row.download,
  type: kunList(row.type),
  language: kunList(row.language),
  platform: kunList(row.platform),
  created: toKunIsoDate(row.created),
  _count: toGalgameCardCount(row),
  averageRating: row.rating_stat?.avg_overall
    ? Math.round(row.rating_stat.avg_overall * 10) / 10
    : 0
})
