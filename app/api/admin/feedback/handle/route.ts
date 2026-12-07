import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { adminHandleFeedbackSchema } from '~/validations/admin'
import { createMessage } from '~/server/message/message'
import { invalidateUnread } from '~/server/message/unread/cache'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { sliceCodePoints } from '~/utils/text/unicode'
import type { KunActor } from '~/constants/role'

// 通知里引用的反馈正文最多这么多个字符
const QUOTED_FEEDBACK_LENGTH = 200

const handleFeedback = async (
  input: z.infer<typeof adminHandleFeedbackSchema>,
  actor: KunActor
) => {
  const { feedbackId, content: reply } = input
  // 反馈人与正文都不会变, 在事务之前读出来; 「还没被处理」只由事务的第一条语句判定
  const feedback = await prisma.user_feedback.findUnique({
    where: { id: feedbackId },
    select: { user_id: true, content: true }
  })
  if (!feedback) {
    return '未找到该反馈'
  }
  const uid = feedback.user_id
  const replyShown = reply || '无处理留言'

  const failure = await kunTx('admin.feedback.handle', async (ctx) => {
    const { tx } = ctx
    // 幂等闸门: 只有还没处理的反馈命中, 防止并发双击重复通知
    const handled = await tx.user_feedback.updateMany({
      where: { id: feedbackId, status: 'open' },
      data: {
        status: 'handled',
        handler_reply: reply,
        handler_id: actor.uid,
        handled_at: new Date()
      }
    })
    if (!handled.count) {
      ctx.fail('该反馈已被处理')
    }

    await createMessage(
      {
        type: 'feedback',
        content: `您的反馈已处理\n\n反馈内容：${sliceCodePoints(feedback.content, QUOTED_FEEDBACK_LENGTH)}\n处理回复：${replyShown}`,
        recipient_id: uid,
        link: '/'
      },
      tx
    )

    await recordAdminAudit(tx, actor, {
      action: 'feedback.handle',
      summary: `管理员 ${actor.name} 处理了一条反馈 (反馈 ID: ${feedbackId}, 用户 ID: ${uid})\n处理回复: ${replyShown}`
    })
  })
  if (typeof failure === 'string') {
    return failure
  }
  await invalidateUnread(uid).catch(() => undefined)
  return {}
}

export const POST = kunRoute.post({
  auth: 'user',
  capability: 'admin.access',
  audit: ['feedback.handle'],
  input: adminHandleFeedbackSchema,
  handler: ({ input, actor }) => handleFeedback(input, actor)
})
