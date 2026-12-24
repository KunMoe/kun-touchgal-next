import * as z from 'zod'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { createMessage } from '~/server/message/message'
import { approveGameResourceSchema } from '~/validations/admin'
import { kunTx } from '~/server/db/tx'
import { RESOURCE_STATUS } from '~/constants/contentStatus'
import { transitionResources } from '~/server/content/resource/transition'
import { invalidateUnread } from '~/server/message/unread/cache'
import { RESOURCE_TRANSITIONS } from '~/utils/content/transitions'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { buildResourceLink } from '~/utils/game/gameLink'
import type { KunActor } from '~/constants/role'

const approveGameResource = async (
  input: z.infer<typeof approveGameResourceSchema>,
  actor: KunActor
) => {
  const { resourceId } = input

  const resource = await prisma.orm.public.game_resource
    .where({ id: resourceId })
    .include('user', (user) => kunRequired(user.select('name')))
    .include('game', (game) => kunRequired(game.select('name', 'unique_id')))
    .first()
  if (!resource) {
    return '该资源不存在'
  }
  if (resource.status !== RESOURCE_STATUS.awaitingApproval) {
    return '当前资源状态无需审核'
  }

  const result = await kunTx('admin.resource.approve', async (ctx) => {
    // 上面的状态检查在事务外。命令在行锁下再判一次「仍是待初审」: 并发的拒绝已删除
    // 该行, 或已被另一次通过处理时, 这里得到空集, 走字符串错误契约而不是 500。
    // 待初审的资源不送 AI 审核, 没有在途任务可作废
    const moved = await transitionResources(ctx, [resourceId], {
      ...RESOURCE_TRANSITIONS.approveFirst,
      openTasks: 'keep'
    })
    if (!moved.length) {
      ctx.fail('当前资源状态无需审核')
    }

    await createMessage(
      {
        type: 'system',
        content: `您上传的资源「${resource.name || resource.game.name}」已通过审核，感谢分享！`,
        recipient_id: resource.user_id,
        link: buildResourceLink(resource.game.unique_id, resource.id)
      },
      ctx.tx
    )

    await recordAdminAudit(ctx.tx, actor, {
      action: 'resource.approve',
      summary: `管理员 ${actor.name} 审核通过了一条资源\n\nGalgame 名称:${resource.game.name}\n资源 ID:${resource.id}\n资源标题:${resource.name}\n上传用户:${resource.user.name}`
    })
  })
  if (typeof result === 'string') {
    return result
  }

  await invalidateUnread(resource.user_id).catch(() => undefined)

  return {}
}

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['resource.approve'],
  legacyDeny: { unauthenticated: '未登录', forbidden: '仅超级管理员可访问' },
  input: approveGameResourceSchema,
  handler: ({ input, actor }) => approveGameResource(input, actor)
})
