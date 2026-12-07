import { prisma } from '~/prisma/index'
import { finishKunSecurityEvent } from '~/server/auth/securityEvents'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { disableTwoFactor } from '~/server/auth/twoFactorState'
import { adminDisableUser2FASchema } from '~/validations/admin'
import { isSuperAdminRole } from '~/constants/permission'
import type { KunActor } from '~/constants/role'

const disableUser2FAByAdmin = async (
  input: { uid: number },
  actor: KunActor
) => {
  const user = await prisma.user.findUnique({
    where: { id: input.uid },
    select: {
      id: true,
      name: true,
      role: true,
      enable_2fa: true
    }
  })
  if (!user) {
    return '未找到该用户'
  }
  // 与后台改用户同一条规则 (isSuperAdminRole): 本人关 2FA 要过第二因子, 后台不能绕过它
  if (isSuperAdminRole(user.role)) {
    return '不能在后台关闭超级管理员的两步验证'
  }
  if (!user.enable_2fa) {
    return '该用户尚未启用两步验证'
  }

  const failure = await kunTx('admin.user.twoFactor.disable', async (ctx) => {
    const disabled = await disableTwoFactor(
      { kind: 'admin-override', adminUid: actor.uid, uid: input.uid },
      ctx.tx
    )
    if (disabled.outcome !== 'disabled') {
      ctx.fail('该用户尚未启用两步验证')
    }

    await recordAdminAudit(ctx.tx, actor, {
      action: 'user.2fa_disable',
      summary: `管理员 ${actor.name} 关闭了用户 ${user.name} (${user.id}) 的两步验证`
    })
  })
  if (failure) {
    return failure
  }

  await finishKunSecurityEvent(input.uid, '2fa-disabled-by-admin')
  return {}
}

export const POST = kunRoute.post({
  auth: 'user',
  capability: 'admin.access',
  audit: ['user.2fa_disable'],
  input: adminDisableUser2FASchema,
  handler: ({ input, actor }) => disableUser2FAByAdmin(input, actor)
})
