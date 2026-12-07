import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunLog } from '~/lib/log.server'
import { parseCookies } from '~/utils/cookies'
import { verify2FA } from '~/app/api/utils/verify2FA'
import { isTwoFactorChallengeActive } from '~/app/api/auth/_twoFactorChallenge'

// 认的是 2FA 临时令牌, 不是站点会话
export const GET = kunRoute.get({
  auth: 'public',
  handler: async ({ req }) => {
    const tempToken = parseCookies(req.headers.get('cookie') ?? '')[
      'kun-galgame-patch-moe-2fa-token'
    ]
    if (!tempToken) {
      return '未找到临时令牌'
    }

    const payload = verify2FA(tempToken)
    if (!payload) {
      return '2FA 临时令牌已过期, 时效为 10 分钟'
    }

    try {
      const isActive = await isTwoFactorChallengeActive(payload.jti, payload.id)
      if (!isActive) {
        return '2FA 临时令牌已失效, 请重新登录'
      }
    } catch (error) {
      kunLog('auth.dependency_failed', { stage: '2fa_challenge_check' }, error)
      // 没问到 challenge 还在不在, 不是「令牌无效」: 回 503。登录第二步把 200 的字符串一律当成
      // 令牌无效、退回登录页, 只有请求没得到 2xx 应答时才留在原地
      return NextResponse.json('2FA 验证服务暂不可用, 请稍后重试', {
        status: 503
      })
    }

    return payload
  }
})
