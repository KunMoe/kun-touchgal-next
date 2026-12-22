import { Prisma } from '~/prisma/generated/prisma/client'
import { visibleSql } from '~/server/content/visibility'
import { commentHtmlText } from '~/server/patch/comment/html'
import { toKunIsoDate } from '~/utils/isoDate'
import type { KunTx } from '~/prisma/index'
import type { PatchComment } from '~/types/api/patch'
import type { KunSafeHtml } from '~/types/content'
import type { ContentViewer } from '~/utils/content/policy'

// 评论 DTO 只在这里产出: 评论分页, 以及发布与编辑的响应。前端拿发布 / 编辑的响应整条
// 换进评论树 (components/patch/comment/ 的 upsertComment / replaceComment), 所以写接口的
// 响应必须与分页出自同一个投影、同一个映射, 树里的位置 (所在根评论、回复了谁) 也由服务端
// 按分页的语义算

export const commentDtoSelect = (patchId: number) =>
  ({
    id: true,
    content: true,
    content_html: true,
    content_html_version: true,
    is_spoiler: true,
    status: true,
    parent_id: true,
    user_id: true,
    patch_id: true,
    created: true,
    updated: true,
    user: {
      select: {
        id: true,
        name: true,
        avatar: true
      }
    },
    patch: {
      select: {
        unique_id: true
      }
    },
    // patch_id 过滤对根评论与后代评论恒真, 勿删: 无外层条件时 Prisma 把 _count
    // 编译成点赞表整表 GROUP BY, 有它才下推成按本 patch 聚合
    _count: {
      select: { like_by: { where: { comment: { patch_id: patchId } } } }
    }
  }) satisfies Prisma.patch_commentSelect

// 发布与编辑写入之后读回这一行: 再带上父评论 (推出它在树里的位置) 与操作者自己的点赞关系。
// patchId 取行自己的 patch_id: 对不上的话上面的过滤把这一行的点赞全滤掉
export const commentWriteSelect = (patchId: number, uid: number) =>
  ({
    ...commentDtoSelect(patchId),
    like_by: { where: { user_id: uid }, select: { user_id: true } },
    parent: {
      select: {
        id: true,
        parent_id: true,
        patch_id: true,
        user: { select: { id: true, name: true, avatar: true } }
      }
    }
  }) satisfies Prisma.patch_commentSelect

type CommentDtoRow = Prisma.patch_commentGetPayload<{
  select: ReturnType<typeof commentDtoSelect>
}>

type CommentWriteRow = Prisma.patch_commentGetPayload<{
  select: ReturnType<typeof commentWriteSelect>
}>

// 评论在树里的位置。树只有两层: 根评论的全部后代都摊平在它的 reply 里, 所以 rootId 是
// 所在根评论的 id (根评论自己为 null), replyToUser 是直接父评论的作者 (直接回复根评论时为 null)
export interface CommentThread {
  rootId: number | null
  replyToUser: KunUser | null
}

const toKunUser = (user: KunUser): KunUser => ({
  id: user.id,
  name: user.name,
  avatar: user.avatar
})

// html 由调用方给: 分页取落库的或回落重渲染的 (html.ts 的 resolveCommentHtml), 写入取这次
// 渲染的。摘要只在这里由 html 派生
export const toPatchComment = (
  row: CommentDtoRow,
  ctx: CommentThread & { html: KunSafeHtml; isLike: boolean },
  reply: PatchComment[] = []
): PatchComment => ({
  id: row.id,
  uniqueId: row.patch.unique_id,
  content: ctx.html,
  contentPreview: commentHtmlText(ctx.html),
  isLike: ctx.isLike,
  isSpoiler: row.is_spoiler,
  status: row.status,
  likeCount: row._count.like_by,
  parentId: ctx.rootId,
  replyToId: row.parent_id,
  userId: row.user_id,
  patchId: row.patch_id,
  created: toKunIsoDate(row.created),
  updated: toKunIsoDate(row.updated),
  reply,
  user: toKunUser(row.user),
  quotedContent: null,
  quotedUsername: null,
  replyToUser: ctx.replyToUser && toKunUser(ctx.replyToUser)
})

type CommentRoot = {
  id: number
  patch_id: number
  parent_id: number | null
  resource_id: number | null
  created: Date
}

// 沿 parent_id 上溯到所在的根评论 (parent_id 为空的那一条)。给了 visibleTo 时只沿对他可见的
// 评论上溯, 与评论分页的树一致 (中间隔着看不见的评论就没有根); 写路径不给, 只按结构上溯
export const findCommentRoot = async (
  db: KunTx,
  commentId: number,
  patchId: number,
  visibleTo?: ContentViewer
): Promise<CommentRoot | null> => {
  const visible = (alias: 'patch_comment' | 'pc') =>
    visibleTo ? visibleSql('comment', visibleTo, alias) : Prisma.sql`TRUE`
  const rows = await db.$queryRaw<CommentRoot[]>`
    WITH RECURSIVE ancestors AS (
      SELECT id, patch_id, parent_id, resource_id, created
      FROM patch_comment
      WHERE id = ${commentId} AND patch_id = ${patchId}
        AND ${visible('patch_comment')}
      UNION ALL
      SELECT pc.id, pc.patch_id, pc.parent_id, pc.resource_id, pc.created
      FROM patch_comment pc
      INNER JOIN ancestors a ON pc.id = a.parent_id
      WHERE pc.patch_id = ${patchId}
        AND ${visible('pc')}
    )
    SELECT id, patch_id, parent_id, resource_id, created
    FROM ancestors
    WHERE parent_id IS NULL
    LIMIT 1
  `
  return rows[0] ?? null
}

// 由父评论推出位置, 语义同 get.ts 组装分页时的 isReplyToRoot / directParent。只有回复的回复
// 才要上溯求根。写路径在事务里、拿着父评论 (发布) 或这一行 (编辑) 的锁之后调用: 删掉上溯链上
// 任何一条都要级联删到被锁的这一行, 所以根一定在
export const resolveCommentThread = async (
  db: KunTx,
  parent: {
    id: number
    parent_id: number | null
    patch_id: number
    user: KunUser
  } | null
): Promise<CommentThread> => {
  if (!parent) {
    return { rootId: null, replyToUser: null }
  }
  if (parent.parent_id === null) {
    return { rootId: parent.id, replyToUser: null }
  }
  const root = await findCommentRoot(db, parent.id, parent.patch_id)
  if (!root) {
    throw new Error(`评论 ${parent.id} 上溯不到根评论`)
  }
  return { rootId: root.id, replyToUser: parent.user }
}

// 写入之后读回的行 → 与分页同形的完整 DTO (reply 为空: 根评论在前端保留本地已有的回复)
export const toWrittenComment = async (
  db: KunTx,
  row: CommentWriteRow,
  html: KunSafeHtml
): Promise<PatchComment> =>
  toPatchComment(row, {
    html,
    isLike: row.like_by.length > 0,
    ...(await resolveCommentThread(db, row.parent))
  })
