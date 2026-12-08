import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { defineLikeTarget, setLike } from '~/app/api/patch/_like'
import { patchCommentLikeSchema } from '~/validations/patch'
import { buildCommentLink } from '~/utils/patch/buildCommentLink'
import { invalidatePatchCommentCache } from '~/server/patch/comment/cache'
import { commentExcerpt } from '~/server/patch/comment/html'
import {
  decideContentAction,
  isCommentContainerVisible
} from '~/utils/content/policy'

const commentLikeTarget = defineLikeTarget({
  name: 'comment.like',
  load: async (id, viewer) => {
    const found = await prisma.patch_comment.findUnique({
      where: { id },
      include: {
        patch: { select: { unique_id: true } },
        resource: { select: { status: true, user_id: true } }
      }
    })
    return decideContentAction('comment', found, viewer, 'like', {
      containerVisible: isCommentContainerVisible(found?.resource, viewer)
    })
  },
  // 评论行已被钉住, 外键命中只剩用户行 (点赞者或评论作者被并发删号)
  notFound: '未找到评论',
  // 点赞行与这条赞的站内信都挂在评论下面: 动它们之前先对评论行取 KEY SHARE
  // (LOCK_PROTOCOL 规则 K), 与拿着评论行的删除在评论行上排队。评论已被删掉的话在这里
  // 就知道, 不再往下走
  pin: async (ctx, comment) => {
    const pinned = await ctx.tx.$queryRaw<Array<{ id: number }>>`
      SELECT id FROM patch_comment WHERE id = ${comment.id} FOR KEY SHARE`
    if (!pinned.length) {
      ctx.fail('未找到评论')
    }
  },
  insertLike: (tx, uid, comment) =>
    tx.user_patch_comment_like_relation.createMany({
      data: { user_id: uid, comment_id: comment.id },
      skipDuplicates: true
    }),
  deleteLike: (tx, uid, comment) =>
    tx.user_patch_comment_like_relation.deleteMany({
      where: { user_id: uid, comment_id: comment.id }
    }),
  notice: (comment) => ({
    content: `赞了您的评论：${commentExcerpt(comment, 107)}`,
    link: buildCommentLink(
      comment.patch.unique_id,
      comment.id,
      comment.resource_id
    )
  }),
  // 早期的通知只链到补丁页, 按「补丁页链接 + 同一段内容」认出来一并删掉。那时的正文是
  // 原文按 UTF-16 截的前 107 个码元, 不是现在的显示文本, 这里照旧拼, 勿改成 notice.content
  noticeMatch: (comment, notice) => ({
    OR: [
      { link: notice.link },
      {
        link: `/${comment.patch.unique_id}`,
        content: `赞了您的评论：${comment.content.slice(0, 107)}`
      }
    ]
  }),
  // 评论分页共享缓存内嵌 likeCount 且有 UI 消费方 (CommentLike 直接渲染计数),
  // 不失效会与读路径按 uid 叠加的 isLike 矛盾 (红心已亮但计数仍是旧值)。点赞是该缓存
  // 的高频写路径, 此处明知会压低命中率仍选一致性 (取舍同资源点赞, 与 download
  // 计数的相反裁定之别在于后者无 UI 消费方); 若日后命中率不可接受, 出路是把 likeCount
  // 移出缓存载荷改由读路径补齐, 而不是退回不失效
  invalidate: (ctx, comment) =>
    ctx.afterCommit('patch.comment.cache', () =>
      invalidatePatchCommentCache(comment.patch_id)
    )
})

export const PUT = kunRoute.put({
  auth: 'user',
  input: patchCommentLikeSchema,
  handler: async ({ input, actor }) => {
    // 成功时是点赞后的布尔状态, kunRoute 的返回类型不收布尔, 在这里序列化
    const response = await setLike(
      commentLikeTarget,
      input.commentId,
      actor,
      input.isLike
    )
    return NextResponse.json(response)
  }
})
