import { cookies } from 'next/headers'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import {
  deleteKunTokenSession,
  getKunLoginSessions
} from '~/server/auth/session'
import {
  applyKunCredentialChange,
  finishKunSecurityEvent
} from '~/server/auth/securityEvents'
import { tokenStampOf } from '~/server/auth/securityStamp'
import { revokeLoginSessionSchema } from '~/validations/user'

export const GET = kunRoute.get({
  auth: 'user',
  handler: async ({ actor: payload }) =>
    getKunLoginSessions(payload.uid, payload.jti)
})

export const POST = kunRoute.post({
  auth: 'user',
  handler: async ({ actor: payload }) => {
    // 没有凭据要写, 只按策略刷新安全戳 (刷新了的话当前会话随后重签)
    const { count, stamp } = await applyKunCredentialChange(prisma, {
      uid: payload.uid,
      event: 'other-sessions-revoked',
      data: {},
      currentStamp: tokenStampOf(payload)
    })
    // 戳在这个请求通过鉴权之后被别处刷新过 (重置密码、另一台设备也点了退出其它设备):
    // 这个会话本该失效, 不能接着去删别人的会话再把自己重签回来
    if (!count) {
      return '登录状态已变化, 请重新登录'
    }
    const { revokedOthers, currentLost } = await finishKunSecurityEvent(
      payload.uid,
      'other-sessions-revoked',
      { current: payload, stamp }
    )
    // 写戳之后、重签之前这个会话被别处吊销了: 本机也已登出, 不报「已撤销其它会话」
    if (currentLost) {
      return '登录状态已变化, 请重新登录'
    }
    return { revokedCount: revokedOthers }
  }
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  input: revokeLoginSessionSchema,
  handler: async ({ input, actor: payload }) => {
    // 已经不在了 (过期, 或别处先登出了它) 不是失败: 要的结果已经达到。revoked 为 false 说明
    // 页面手里的列表是旧的, 它据此重读
    const revoked = await deleteKunTokenSession(payload.uid, input.sessionId)

    const revokedCurrent = input.sessionId === payload.jti
    if (revokedCurrent) {
      const cookie = await cookies()
      cookie.delete('kun-galgame-patch-moe-token')
    }

    return { revoked, revokedCurrent }
  }
})
