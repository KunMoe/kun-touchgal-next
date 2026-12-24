import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { adminModerationRetrySchema } from '~/validations/admin'
import { requeueModerationTask } from '~/server/moderation/apply'

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['moderation.retry'],
  input: adminModerationRetrySchema,
  handler: async ({ input, actor }) => {
    const task = await prisma.orm.public.moderation_task
      .where({ id: input.taskId })
      .first()
    if (!task) {
      return '未找到该审核任务'
    }
    if (task.status !== 'manual') {
      return '仅转人工的任务可以重试'
    }
    // verdict 非空说明是 AI 拿不准 (m=1) 转人工, 内容已放行, 重跑无意义
    if (task.verdict !== null) {
      return '该任务已有 AI 裁决, 请直接改判'
    }

    const requeued = await requeueModerationTask(task.id)
    if (requeued === 0) {
      return '该任务已被处理, 请刷新后重试'
    }

    await recordAdminAudit(prisma, actor, {
      action: 'moderation.retry',
      summary: `管理员 ${actor.name} 将审核任务 (ID: ${task.id}, 类型: ${task.content_type}, 用户 ID: ${task.user_id}) 重新加入审核队列`
    })

    return {}
  }
})
