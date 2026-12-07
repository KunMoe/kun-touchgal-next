import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { createMessage } from '~/server/message/message'
import { approveCreatorSchema } from '~/validations/admin'
import {
  applyKunCredentialChange,
  finishKunSecurityEvent
} from '~/server/auth/securityEvents'
import { invalidateUnread } from '~/server/message/unread/cache'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { readCreatorApplicant } from '~/server/ticket/creatorApplication'
import { KUN_ROLE } from '~/constants/role'
import type { KunActor } from '~/constants/role'

const approveCreator = async (
  input: z.infer<typeof approveCreatorSchema>,
  actor: KunActor
) => {
  const { applicationId } = input
  const applicant = await readCreatorApplicant(applicationId)
  if (!applicant) {
    return '未找到该创作者请求'
  }
  const { uid } = applicant

  const failure = await kunTx('admin.creator.approve', async (ctx) => {
    const { tx: prisma } = ctx
    // 幂等闸门: 只有待处理的申请可以通过, 防止重复处理与并发双击
    const handled = await prisma.creator_application.updateMany({
      where: { id: applicationId, status: 'pending' },
      data: {
        status: 'approved',
        handler_id: actor.uid,
        handled_at: new Date()
      }
    })
    if (!handled.count) {
      ctx.fail('该申请已被处理, 请刷新后重试')
    }

    // 仅提升普通用户, 避免把积压申请期间已提拔的管理员降级;
    // 命中 0 行不算失败, 申请照样标记通过
    await applyKunCredentialChange(prisma, {
      uid,
      event: 'creator-approved',
      where: { role: { lt: KUN_ROLE.CREATOR } },
      data: { role: { set: KUN_ROLE.CREATOR } }
    })

    await createMessage(
      {
        type: 'apply',
        content: '恭喜，您的创作者申请已通过！',
        recipient_id: uid,
        link: '/apply/success'
      },
      prisma
    )

    await recordAdminAudit(prisma, actor, {
      action: 'creator.approve',
      summary: `管理员 ${actor.name} 同意了一位创作者申请\n\n创作者信息:\n用户名:${applicant.name}\n已发布资源数:${applicant.resourceCount}`
    })
  })
  if (typeof failure === 'string') {
    return failure
  }
  // 升权: 策略表只失效会话缓存, 不登出
  await finishKunSecurityEvent(uid, 'creator-approved')
  await invalidateUnread(uid).catch(() => undefined)
  return {}
}

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['creator.approve'],
  input: approveCreatorSchema,
  handler: ({ input, actor }) => approveCreator(input, actor)
})
