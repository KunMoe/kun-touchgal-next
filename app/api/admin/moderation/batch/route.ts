import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { kunLog } from '~/lib/log.server'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { adminModerationBatchSchema } from '~/validations/admin'
import {
  applyModerationVerdict,
  requeueModerationTask
} from '~/server/moderation/apply'

const actionLogLabelMap: Record<'approve' | 'reject' | 'retry', string> = {
  approve: '改判为通过',
  reject: '改判为拒绝',
  retry: '重新加入审核队列'
}

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['moderation.batch'],
  input: adminModerationBatchSchema,
  handler: async ({ input, actor }) => {
    const taskIds = [...new Set(input.taskIds)]
    const tasks = await prisma.orm.public.moderation_task
      .where((task) => task.id.in(taskIds))
      .all()
    const taskMap = new Map(tasks.map((task) => [task.id, task]))

    const succeededIds: number[] = []
    const failedIds: number[] = []

    // 逐条处理, 但客户端提交一个网络往返. 单条失败 (状态已变、S3 超时等)
    // 只计入 failedIds, 不影响同批其余任务
    for (const taskId of taskIds) {
      const task = taskMap.get(taskId)
      if (!task) {
        failedIds.push(taskId)
        continue
      }

      try {
        if (input.action === 'retry') {
          // verdict 非空为 AI 拿不准 (m=1) 转人工, 内容已放行, 重跑无意义
          if (task.status !== 'manual' || task.verdict !== null) {
            failedIds.push(taskId)
            continue
          }
          const requeued = await requeueModerationTask(task.id)
          if (requeued === 0) {
            failedIds.push(taskId)
          } else {
            succeededIds.push(taskId)
          }
          continue
        }

        if (task.status !== 'pending' && task.status !== 'manual') {
          failedIds.push(taskId)
          continue
        }
        const approve = input.action === 'approve'
        const applied = await applyModerationVerdict({
          task,
          approved: approve,
          rejectReason: approve ? undefined : '经人工复核为违规内容',
          model: 'admin',
          fromStatus: task.status as 'pending' | 'manual'
        })
        if (applied) {
          succeededIds.push(taskId)
        } else {
          failedIds.push(taskId)
        }
      } catch (error) {
        kunLog(
          'admin.batch_item_failed',
          { kind: 'moderation', action: input.action, id: taskId },
          error
        )
        failedIds.push(taskId)
      }
    }

    // 审计日志失败不遮蔽已生效的裁决: 内容已对用户生效, 绝不能因一行日志返回 500
    // 让管理员重试一整个已提交的批次
    if (succeededIds.length) {
      // eslint-disable-next-line kun/inv-audit-01 -- 裁决已逐条提交, 日志写失败时回 500 会让管理员把整批重做一遍; 只记 admin.log_write_failed
      await recordAdminAudit(prisma, actor, {
        action: 'moderation.batch',
        summary: `管理员 ${actor.name} 批量将 ${succeededIds.length} 个审核任务${actionLogLabelMap[input.action]}\n任务 ID: ${succeededIds.join(', ')}`
      }).catch((error) =>
        kunLog('admin.log_write_failed', { action: input.action }, error)
      )
    }

    return { success: succeededIds.length, failedIds }
  }
})
