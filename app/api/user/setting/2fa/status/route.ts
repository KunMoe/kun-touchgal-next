import { prisma } from '~/prisma/index'
import {
  kunRoute,
  kunSessionUnavailableResponse
} from '~/app/api/utils/kunRoute'

const get2FAStatus = async (uid?: number) => {
  if (!uid) {
    return { enabled: false, hasSecret: false, backupCodeLength: 0 }
  }

  const user = await prisma.user.findUnique({
    where: { id: uid },
    select: {
      enable_2fa: true,
      two_factor_secret: true,
      two_factor_backup: true
    }
  })

  return {
    enabled: user?.enable_2fa || false,
    hasSecret: !!user?.two_factor_secret,
    backupCodeLength: user?.two_factor_backup
      ? user.two_factor_backup.length
      : 0
  }
}

export const GET = kunRoute.get({
  auth: 'optional',
  handler: async ({ req, actor: payload }) => {
    // 游客回固定的「未启用」。会话不可用不是游客: 拿这句否定作答, 安全设置会把开着两步验证的
    // 账号显示成「未开启」
    if (!payload) {
      const unavailable = await kunSessionUnavailableResponse(req)
      if (unavailable) {
        return unavailable
      }
    }
    return get2FAStatus(payload?.uid)
  }
})
