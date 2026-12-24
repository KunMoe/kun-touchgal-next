import * as z from 'zod'
import { cookies } from 'next/headers'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunLog } from '~/lib/log.server'
import { establishKunSession } from '~/server/auth/session'
import { prisma } from '~/prisma/index'
import { getUserStatus } from '~/app/api/user/status/service'
import { parseCookies } from '~/utils/cookies'
import { verify2FA } from '~/app/api/utils/verify2FA'
import { verifyLogin2FASchema } from '~/validations/auth'
import { getRemoteIp } from '~/lib/http/getRemoteIp'
import {
  consumeTwoFactorChallenge,
  reserveTwoFactorAttempt
} from '~/app/api/auth/_twoFactorChallenge'
import {
  checkTotp,
  SECOND_FACTOR_FAILURE_MESSAGE
} from '~/server/auth/secondFactor'
import { consumeTwoFactorBackupCode } from '~/server/auth/twoFactorBackupCode'
import {
  rejectOnStampMismatch,
  stampValueOf,
  tokenStampOf
} from '~/server/auth/securityStamp'
import type { KunGalgameStatelessPayload } from '~/types/api/session'
import type { TwoFactorAttemptReservation } from '~/app/api/auth/_twoFactorChallenge'

const verifyLogin2FA = async (
  input: z.infer<typeof verifyLogin2FASchema>,
  challenge: KunGalgameStatelessPayload,
  context: { ip: string; userAgent: string }
) => {
  const { token, isBackupCode } = input
  const { id: uid, jti } = challenge

  const user = await prisma.orm.public.user
    .where({ id: uid })
    .select(
      'id',
      'name',
      'role',
      'status',
      'security_stamp',
      'enable_2fa',
      'two_factor_secret'
    )
    .first()

  if (!user || !user.enable_2fa) {
    return '用户未启用 2FA'
  }

  // 第一步之后凭据变过 (改密、重置): 这次挑战作废, 在消费备份码或登记验证码之前就拒绝
  const challengeStamp = tokenStampOf(challenge)
  const userStamp = stampValueOf(user.security_stamp)
  if (
    challengeStamp !== userStamp &&
    rejectOnStampMismatch('two-factor', {
      uid,
      jti,
      tokenStamp: challengeStamp,
      userStamp
    })
  ) {
    const cookie = await cookies()
    cookie.delete('kun-touchgal-2fa-token')
    return '2FA 临时令牌已失效, 请重新登录'
  }

  if (isBackupCode) {
    if (!(await consumeTwoFactorBackupCode(uid, token))) {
      return SECOND_FACTOR_FAILURE_MESSAGE.invalid
    }
  } else {
    const totp = await checkTotp(uid, user.two_factor_secret, token)
    if (totp !== 'ok') {
      return SECOND_FACTOR_FAILURE_MESSAGE[totp]
    }
  }

  const cookie = await cookies()
  const challengeConsumed = await consumeTwoFactorChallenge(
    jti,
    uid,
    context.ip
  )
  if (!challengeConsumed) {
    cookie.delete('kun-touchgal-2fa-token')
    return '2FA 临时令牌已失效, 请重新登录'
  }
  cookie.delete('kun-touchgal-2fa-token')

  const established = await establishKunSession(user, context)
  if (!established.ok) {
    return established.message
  }

  return getUserStatus(user.id)
}

// 认的是登录第一步签发的 2FA 临时令牌, 不是站点会话
export const POST = kunRoute.post({
  auth: 'public',
  input: verifyLogin2FASchema,
  handler: async ({ req, input }) => {
    const tempToken = parseCookies(req.headers.get('cookie') ?? '')[
      'kun-touchgal-2fa-token'
    ]
    if (!tempToken) {
      return '未找到临时令牌'
    }
    const payload = verify2FA(tempToken)
    if (!payload) {
      return '2FA 临时令牌已过期, 时效为 10 分钟'
    }

    const ip = getRemoteIp(req.headers)
    let reservation: TwoFactorAttemptReservation
    try {
      reservation = await reserveTwoFactorAttempt(payload.jti, payload.id, ip)
    } catch (error) {
      kunLog('auth.dependency_failed', { stage: '2fa_attempt_reserve' }, error)
      return '2FA 验证服务暂不可用, 请稍后重试'
    }

    if (!reservation.allowed) {
      const cookie = await cookies()
      cookie.delete('kun-touchgal-2fa-token')
      if (
        reservation.reason === 'expired' ||
        reservation.reason === 'invalid'
      ) {
        return '2FA 临时令牌已失效, 请重新登录'
      }
      return '2FA 尝试次数过多, 请稍后重新登录'
    }

    let response: Awaited<ReturnType<typeof verifyLogin2FA>>
    try {
      response = await verifyLogin2FA(input, payload, {
        ip,
        userAgent: req.headers.get('user-agent') ?? ''
      })
    } catch (error) {
      kunLog('auth.dependency_failed', { stage: '2fa_verify' }, error)
      return '2FA 验证服务暂不可用, 请稍后重试'
    }

    if (typeof response === 'string' && reservation.remainingAttempts === 0) {
      const cookie = await cookies()
      cookie.delete('kun-touchgal-2fa-token')
      return '2FA 尝试次数过多, 请重新登录'
    }
    return response
  }
})
