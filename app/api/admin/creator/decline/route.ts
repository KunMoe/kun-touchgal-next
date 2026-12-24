import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { createMessage } from '~/server/message/message'
import { declineCreatorSchema } from '~/validations/admin'
import { invalidateUnread } from '~/server/message/unread/cache'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { readCreatorApplicant } from '~/server/ticket/creatorApplication'
import type { KunActor } from '~/constants/role'

const declineCreator = async (
  input: z.infer<typeof declineCreatorSchema>,
  actor: KunActor
) => {
  const { applicationId, reason } = input
  const applicant = await readCreatorApplicant(applicationId)
  if (!applicant) {
    return '未找到该创作者请求'
  }
  const { uid } = applicant

  const failure = await kunTx('admin.creator.decline', async (ctx) => {
    const { tx: prisma } = ctx
    // 幂等闸门: 只有待处理的申请可以拒绝, 同时挡掉「通过后再拒绝」
    const handled = await prisma.orm.public.creator_application
      .where({ id: applicationId, status: 'pending' })
      .updateAndCount({
        status: 'declined',
        reason,
        handler_id: actor.uid,
        handled_at: new Date()
      })
    if (handled === 0) {
      ctx.fail('该申请已被处理, 请刷新后重试')
    }

    await createMessage(
      {
        type: 'apply',
        content: `您的创作者申请未通过，原因：${reason}`,
        recipient_id: uid,
        link: '/'
      },
      prisma
    )

    await recordAdminAudit(prisma, actor, {
      action: 'creator.decline',
      summary: `管理员 ${actor.name} 拒绝了一位创作者申请\n\n拒绝原因:${reason}\n创作者信息:\n用户名:${applicant.name}\n已发布资源数:${applicant.resourceCount}`
    })
  })
  if (typeof failure === 'string') {
    return failure
  }
  await invalidateUnread(uid).catch(() => undefined)
  return {}
}

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['creator.decline'],
  input: declineCreatorSchema,
  handler: ({ input, actor }) => declineCreator(input, actor)
})
