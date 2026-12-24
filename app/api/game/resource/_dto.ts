import { kunModels, kunRequired } from '~/prisma/builder'
import { GalgameCardWithLimitSelectField } from '~/constants/api/select'
import { kunList } from '~/server/db/lists'
import { toKunIsoDate } from '~/utils/isoDate'
import type { GameResource, GameResourceCore } from '~/types/api/game'
import type { AdminResource } from '~/types/api/admin'
import type { KunRowOf } from '~/prisma/builder'

// 资源 DTO 只在这里产出: 前台列表、详情、发布与编辑的响应、后台两个列表, 取数用这里的
// include, 映射用这里的函数。前端拿发布 / 编辑的响应整条换进列表, 所以写接口的响应必须与
// 列表的 GET 出自同一个投影、同一个映射, 不能另抄一份再给拿不到的字段填占位值 (P04-01)

const linksInOrder = kunModels.game_resource_link.fragment((links) =>
  links.orderBy((link) => link.sort_order.asc())
)

// 三种 DTO 共有的字段
export const resourceCoreInclude = kunModels.game_resource.fragment(
  (resources) =>
    resources
      .include('game', (game) => kunRequired(game.select('unique_id')))
      .include('user', (user) =>
        kunRequired(user.select('id', 'name', 'avatar', 'role'))
      )
      .include('links', linksInOrder)
)

// 前台 DTO 多出上传者的资源数与点赞数
export const resourceInclude = kunModels.game_resource.fragment((resources) =>
  resources
    .include('game', (game) => kunRequired(game.select('unique_id')))
    .include('user', (user) =>
      kunRequired(
        user
          .select('id', 'name', 'avatar', 'role')
          .include('game_resource', (resource) => resource.count())
      )
    )
    .include('links', linksInOrder)
    .include('like_by', (like) => like.count())
)

// 点赞数之外再带上这位访客自己的点赞关系
const viewerRelations = (uid: number) =>
  kunModels.game_resource.fragment((resources) =>
    resources
      .include('user', (user) =>
        kunRequired(
          user
            .select('id', 'name', 'avatar', 'role')
            .include('game_resource', (resource) => resource.count())
        )
      )
      .include('links', linksInOrder)
      .include('like_by', (like) =>
        like.combine({
          total: like.count(),
          mine: like.where({ user_id: uid }).select('user_id')
        })
      )
  )

// 列表的绕缓存分支、发布与编辑的响应
export const resourceViewerInclude = (uid: number) =>
  kunModels.game_resource.fragment((resources) =>
    resources
      .with(viewerRelations(uid))
      .include('game', (game) => kunRequired(game.select('unique_id')))
  )

// 资源详情页: 所属游戏要带上整张卡片
export const resourceDetailInclude = (uid: number) =>
  kunModels.game_resource.fragment((resources) =>
    resources
      .with(viewerRelations(uid))
      .include('game', (game) =>
        kunRequired(game.with(GalgameCardWithLimitSelectField))
      )
  )

// 后台列表: 共有字段加游戏名
export const adminResourceInclude = kunModels.game_resource.fragment(
  (resources) =>
    resources
      .include('game', (game) => kunRequired(game.select('unique_id', 'name')))
      .include('user', (user) =>
        kunRequired(user.select('id', 'name', 'avatar', 'role'))
      )
      .include('links', linksInOrder)
)

type ResourceCoreRow = KunRowOf<typeof resourceCoreInclude>
type ResourceRow = KunRowOf<typeof resourceInclude>

// 带着访客自己点赞关系的行
type ResourceViewerRow = KunRowOf<ReturnType<typeof resourceViewerInclude>>

type AdminResourceRow = KunRowOf<typeof adminResourceInclude>

// 逐字段取, 不展开 Prisma 行: 行上的其他列 (链接的 s3_key 这类) 不会不经意进响应。
// 不渲染 noteHtml: 只有详情页 (detail.ts) 需要; note 原文要保留, 编辑弹窗用它预填表单
export const toResourceCore = (row: ResourceCoreRow): GameResourceCore => ({
  id: row.id,
  name: row.name,
  section: row.section,
  uniqueId: row.game.unique_id,
  type: kunList(row.type),
  language: kunList(row.language),
  note: row.note,
  platform: kunList(row.platform),
  emulatorType: kunList(row.emulator_type),
  modelName: row.model_name,
  download: row.download,
  links: row.links.map((link) => ({
    id: link.id,
    storage: link.storage,
    size: link.size,
    code: link.code,
    password: link.password,
    hash: link.hash,
    content: link.content,
    sortOrder: link.sort_order,
    download: link.download
  })),
  status: row.status,
  userId: row.user_id,
  gameId: row.game_id,
  created: toKunIsoDate(row.created),
  user: {
    id: row.user.id,
    name: row.user.name,
    avatar: row.user.avatar,
    role: row.user.role
  }
})

const toFrontResource = (
  row: Omit<ResourceRow, 'like_by'>,
  like: { count: number; isLike: boolean }
): GameResource => {
  const core = toResourceCore(row)
  return {
    ...core,
    likeCount: like.count,
    isLike: like.isLike,
    user: { ...core.user, resourceCount: row.user.game_resource }
  }
}

// isLike 由调用方给: 只有共享缓存里的公开列表这样用 (一律 false, 读出之后再叠加);
// 带着访客点赞关系的查询 (发布、编辑、绕缓存的列表、详情) 用下面的 toViewerResource
export const toGameResource = (
  row: ResourceRow,
  viewer: { isLike: boolean }
): GameResource =>
  toFrontResource(row, { count: row.like_by, isLike: viewer.isLike })

// 行类型要求 like_by 带着访客自己的那一份: 写路径取数漏了访客的点赞关系就 tsc 报错, 不会再填
// 占位值
export const toViewerResource = (row: ResourceViewerRow): GameResource =>
  toFrontResource(row, {
    count: row.like_by.total,
    isLike: row.like_by.mine.length > 0
  })

export const toAdminResource = (row: AdminResourceRow): AdminResource => ({
  ...toResourceCore(row),
  gameName: row.game.name
})
