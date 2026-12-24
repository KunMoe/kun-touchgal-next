import * as z from 'zod'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { COMMENT_STATUS, contentStatusLabel } from '~/constants/contentStatus'
import { transitionComments } from '~/server/content/comment/transition'
import { adminUpdateCommentShadowBanSchema } from '~/validations/admin'
import { COMMENT_TRANSITIONS } from '~/utils/content/transitions'
import type { KunActor } from '~/constants/role'

const statusLabel = (status: number) => contentStatusLabel('comment', status)

export const updateCommentShadowBan = async (
  input: z.infer<typeof adminUpdateCommentShadowBanSchema>,
  actor: KunActor
) => {
  const { commentId, status } = input

  const comment = await prisma.orm.public.game_comment
    .where({ id: commentId })
    .select('id', 'status')
    .include('user', (user) => kunRequired(user.select('name')))
    .first()
  if (!comment) {
    return '未找到该评论'
  }
  if (comment.status === status) {
    return `该评论已处于${statusLabel(status)}状态`
  }

  const failure = await kunTx('admin.comment.shadowBan', async (ctx) => {
    // 管理员的裁决是最终的, 在途的审核任务一并作废 (dry_run 评估保留)。恢复为正常时,
    // 创建时被拦截而没发出的通知由命令在提交后补发
    const [moved] = await transitionComments(ctx, [commentId], {
      ...COMMENT_TRANSITIONS[
        status === COMMENT_STATUS.hidden ? 'hide' : 'unhide'
      ],
      openTasks: 'cancel-keep-dry-run'
    })
    // 上面判的是事务外快照; 行锁下已是目标状态, 或已被删除
    if (!moved) {
      const exists = await ctx.tx.orm.public.game_comment
        .where({ id: commentId })
        .select('id')
        .first()
      return ctx.fail(
        exists ? `该评论已处于${statusLabel(status)}状态` : '未找到该评论'
      )
    }

    await recordAdminAudit(ctx.tx, actor, {
      action: 'comment.status',
      summary: `管理员 ${actor.name} 将用户 ${comment.user.name} 的评论 (ID: ${commentId}) 状态由 ${statusLabel(moved.from)} 修改为 ${statusLabel(status)}`
    })
  })
  return failure ?? {}
}
