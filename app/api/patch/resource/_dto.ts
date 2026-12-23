import { toKunIsoDate } from '~/utils/isoDate'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { PatchResource, PatchResourceCore } from '~/types/api/patch'
import type { AdminResource } from '~/types/api/admin'

// 资源 DTO 只在这里产出: 前台列表、详情、发布与编辑的响应、后台两个列表, 取数用这里的
// include, 映射用这里的函数。前端拿发布 / 编辑的响应整条换进列表, 所以写接口的响应必须与
// 列表的 GET 出自同一个投影、同一个映射, 不能另抄一份再给拿不到的字段填占位值 (P04-01)

// 三种 DTO 共有的字段
export const resourceCoreInclude = {
  patch: { select: { unique_id: true } },
  user: { select: { id: true, name: true, avatar: true, role: true } },
  links: { orderBy: { sort_order: 'asc' } }
} satisfies Prisma.patch_resourceInclude

// 前台 DTO 多出上传者的资源数与点赞数。这里的点赞数不带过滤, 只给资源详情按 id 取一行用;
// 列表与写入的响应用下面带过滤的两个
export const resourceInclude = {
  ...resourceCoreInclude,
  user: {
    select: {
      ...resourceCoreInclude.user.select,
      _count: { select: { patch_resource: true } }
    }
  },
  _count: { select: { like_by: true } }
} satisfies Prisma.patch_resourceInclude

// 资源 tab 的列表。patch_id 过滤对返回行恒真, 勿删: 无外层条件时 Prisma 把 _count 编译成
// 点赞表整表 GROUP BY, 有它 (配合 resource_id 索引) 才下推成按本 patch 聚合
export const resourceListInclude = (patchId: number) =>
  ({
    ...resourceInclude,
    _count: {
      select: { like_by: { where: { resource: { patch_id: patchId } } } }
    }
  }) satisfies Prisma.patch_resourceInclude

// 列表的绕缓存分支、发布与编辑的响应: 再带上这位访客自己的点赞关系。
// patchId 取行自己的 patch_id, 不取请求里的: 对不上的话上面的过滤把这一行的点赞全滤掉
export const resourceViewerInclude = (patchId: number, uid: number) =>
  ({
    ...resourceListInclude(patchId),
    like_by: { where: { user_id: uid }, select: { user_id: true } }
  }) satisfies Prisma.patch_resourceInclude

// 后台列表: 共有字段加游戏名
export const adminResourceInclude = {
  ...resourceCoreInclude,
  patch: { select: { unique_id: true, name: true } }
} satisfies Prisma.patch_resourceInclude

type ResourceCoreRow = Prisma.patch_resourceGetPayload<{
  include: typeof resourceCoreInclude
}>

type ResourceRow = Prisma.patch_resourceGetPayload<{
  include: typeof resourceInclude
}>

// 带着访客自己点赞关系的行 (resourceViewerInclude, 或详情页另加的 like_by)
type ResourceViewerRow = ResourceRow & { like_by: { user_id: number }[] }

type AdminResourceRow = Prisma.patch_resourceGetPayload<{
  include: typeof adminResourceInclude
}>

// 逐字段取, 不展开 Prisma 行: 行上的其他列 (链接的 s3_key 这类) 不会不经意进响应。
// 不渲染 noteHtml: 只有详情页 (detail.ts) 需要; note 原文要保留, 编辑弹窗用它预填表单
export const toResourceCore = (row: ResourceCoreRow): PatchResourceCore => ({
  id: row.id,
  name: row.name,
  section: row.section,
  uniqueId: row.patch.unique_id,
  type: row.type,
  language: row.language,
  note: row.note,
  platform: row.platform,
  emulatorType: row.emulator_type,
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
  patchId: row.patch_id,
  created: toKunIsoDate(row.created),
  user: {
    id: row.user.id,
    name: row.user.name,
    avatar: row.user.avatar,
    role: row.user.role
  }
})

// isLike 由调用方给: 只有共享缓存里的公开列表这样用 (一律 false, 读出之后再叠加);
// 带着访客点赞关系的查询 (发布、编辑、绕缓存的列表、详情) 用下面的 toViewerResource
export const toPatchResource = (
  row: ResourceRow,
  viewer: { isLike: boolean }
): PatchResource => {
  const core = toResourceCore(row)
  return {
    ...core,
    likeCount: row._count.like_by,
    isLike: viewer.isLike,
    user: { ...core.user, resourceCount: row.user._count.patch_resource }
  }
}

// 行类型要求 like_by: 写路径的 include 漏了访客的点赞关系就 tsc 报错, 不会再填占位值
export const toViewerResource = (row: ResourceViewerRow): PatchResource =>
  toPatchResource(row, { isLike: row.like_by.length > 0 })

export const toAdminResource = (row: AdminResourceRow): AdminResource => ({
  ...toResourceCore(row),
  patchName: row.patch.name
})
