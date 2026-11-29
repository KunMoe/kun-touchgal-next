import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { patchCommentUpdateSchema } from '~/validations/patch'
import {
  hasPendingModeration,
  planTextModeration
} from '~/server/moderation/submit'
import { commentSubject } from '~/server/moderation/subject'
import { kunTx } from '~/server/db/tx'
import { editComment } from '~/server/content/comment/edit'
import { prepareCommentContent } from './html'
import { commentWriteSelect, toWrittenComment } from './_dto'
import type { KunActor } from '~/constants/role'
import {
  contentGuard,
  contentSkipMessage,
  decideContentAction,
  pendingTaskBlocks,
  isCommentContainerVisible
} from '~/utils/content/policy'

export const updateComment = async (
  input: z.infer<typeof patchCommentUpdateSchema>,
  actor: KunActor
) => {
  const { commentId, content, isSpoiler } = input

  const found = await prisma.patch_comment.findUnique({
    where: { id: commentId },
    select: {
      id: true,
      user_id: true,
      status: true,
      content: true,
      resource: { select: { status: true, user_id: true } }
    }
  })
  const pendingTask =
    !!found &&
    pendingTaskBlocks(actor) &&
    (await hasPendingModeration('comment', { contentId: commentId }))
  const decision = decideContentAction('comment', found, actor, 'edit', {
    pendingTask,
    containerVisible: isCommentContainerVisible(found?.resource, actor)
  })
  if (!decision.ok) {
    return decision.message
  }
  const comment = decision.row

  const prepared = await prepareCommentContent(content)
  if (typeof prepared === 'string') {
    return prepared
  }

  // 编辑正文后必须重新送审, 否则先发正常内容再改成违规即可绕过审核
  const moderation = await planTextModeration(commentSubject(content), {
    actor,
    previous: commentSubject(comment.content)
  })
  if (typeof moderation === 'string') {
    return moderation
  }

  // 上面判的是事务外快照。同一组条件交给命令在行锁下再判一次: 其间被管理员隐藏的
  // 评论不会被这次编辑写回待审核
  const guard = contentGuard('comment', actor)

  const result = await kunTx('comment.update', async (ctx) => {
    const { row, skipped } = await editComment(ctx, commentId, {
      guard,
      data: {
        ...prepared,
        is_spoiler: isSpoiler,
        edit: Date.now().toString()
      },
      moderation
    })
    if (!row) {
      return ctx.fail(contentSkipMessage('comment', 'edit', skipped))
    }

    // 读回这一行, 与评论分页同一份投影: 响应会被前端整条换进评论树。status 是这次编辑
    // 写入之后的 (被审核拦截时已转待审核); 计数按行自己的 patch_id 过滤 (取自行锁下)
    const written = await ctx.tx.patch_comment.findUniqueOrThrow({
      where: { id: commentId },
      select: commentWriteSelect(row.patch_id, actor.uid)
    })
    return toWrittenComment(ctx.tx, written, prepared.content_html)
  })
  if (typeof result === 'string') {
    return result
  }

  // 过渡: 上线前打开、没有刷新的页面 (旧的 CommentDropdown) 从 contentHtml 取编辑后的正文,
  // 没有它就把这条评论显示成空白。上线满一个发布周期后删
  return { ...result, contentHtml: result.content }
}
