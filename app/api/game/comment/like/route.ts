import { and, or } from '@prisma/orm-postgres/orm-client'
import { NextResponse } from 'next/server'
import { kunRequired } from '~/prisma/builder'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { defineLikeTarget, setLike } from '~/app/api/game/_like'
import { gameCommentLikeSchema } from '~/validations/game'
import { buildCommentLink } from '~/utils/game/gameLink'
import { invalidateGameCommentCache } from '~/server/game/comment/cache'
import { commentExcerpt } from '~/server/game/comment/html'
import {
  decideContentAction,
  isCommentContainerVisible
} from '~/utils/content/policy'

const commentLikeTarget = defineLikeTarget({
  name: 'comment.like',
  load: async (id, viewer) => {
    const found = await prisma.orm.public.game_comment
      .where({ id })
      .include('game', (game) => kunRequired(game.select('unique_id')))
      .include('resource', (resource) => resource.select('status', 'user_id'))
      .first()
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
    const pinned = await ctx.tx.orm.public.game_comment
      .where({ id: comment.id })
      .select('id')
      .forKeyShare()
      .first()
    if (!pinned) {
      ctx.fail('未找到评论')
    }
  },
  insertLike: (tx, uid, comment) =>
    tx.orm.public.user_game_comment_like_relation.createAndCount(
      [{ user_id: uid, comment_id: comment.id }],
      { onConflict: 'skip' }
    ),
  deleteLike: (tx, uid, comment) =>
    tx.orm.public.user_game_comment_like_relation
      .where({ user_id: uid, comment_id: comment.id })
      .deleteAndCount(),
  notice: (comment) => ({
    content: `赞了您的评论：${commentExcerpt(comment, 107)}`,
    link: buildCommentLink(
      comment.game.unique_id,
      comment.id,
      comment.resource_id
    )
  }),
  // 早期的通知只链到游戏页, 按「游戏页链接 + 同一段内容」认出来一并删掉。那时的正文是
  // 原文按 UTF-16 截的前 107 个码元, 不是现在的显示文本, 这里照旧拼, 勿改成 notice.content
  noticeMatch: (comment, notice) => (message) =>
    or(
      message.link.eq(notice.link),
      and(
        message.link.eq(`/${comment.game.unique_id}`),
        message.content.eq(`赞了您的评论：${comment.content.slice(0, 107)}`)
      )
    ),
  // 评论分页共享缓存内嵌 likeCount 且有 UI 消费方 (CommentLike 直接渲染计数),
  // 不失效会与读路径按 uid 叠加的 isLike 矛盾 (红心已亮但计数仍是旧值)。点赞是该缓存
  // 的高频写路径, 此处明知会压低命中率仍选一致性 (取舍同资源点赞, 与 download
  // 计数的相反裁定之别在于后者无 UI 消费方); 若日后命中率不可接受, 出路是把 likeCount
  // 移出缓存载荷改由读路径补齐, 而不是退回不失效
  invalidate: (ctx, comment) =>
    ctx.afterCommit('game.comment.cache', () =>
      invalidateGameCommentCache(comment.game_id)
    )
})

export const PUT = kunRoute.put({
  auth: 'user',
  input: gameCommentLikeSchema,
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
