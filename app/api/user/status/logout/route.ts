import { cookies } from 'next/headers'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunLog } from '~/lib/log.server'
import { parseCookies } from '~/utils/cookies'
import {
  decodeKunSessionToken,
  deleteKunTokenSessionIfCurrent
} from '~/server/auth/session'

const KUN_AUTH_TOKEN_COOKIE = 'kun-galgame-patch-moe-token'

// 登出不经会话解析 (public): 会话服务 (Redis 或库) 不可用时, 这台设备也要退得出去。
// 要吊销哪个会话只凭 cookie 的签名就知道, 而且只吊销这张令牌自己: 存着的已经是另一张
// (重签过) 就不动。吊销这一步没得到 Redis 的答复时只记日志, cookie 照样清掉 (与依赖方登出
// lib/oidc/siteLogout.ts 同一个取舍), 并在应答里说出来 (revokeConfirmed: false)。说的是
// 「没能确认」, 不是「没吊销」: 超时的那条命令可能在 Redis 恢复之后才被执行, 也可能根本没发出去。
// 没吊销掉的会话记录留在服务端直到过期, 可在「登录会话」里再撤销
export const POST = kunRoute.post({
  auth: 'public',
  handler: async ({ req }) => {
    const token = parseCookies(req.headers.get('cookie') ?? '')[
      KUN_AUTH_TOKEN_COOKIE
    ]
    if (!token) {
      return '用户未登录'
    }
    // 带来了 cookie 就清掉, 不管它还成不成立
    const cookie = await cookies()
    cookie.delete(KUN_AUTH_TOKEN_COOKIE)

    // 验签不过 (伪造、过期、别的密钥签的) 是正面的「未登录」, 不必问 Redis
    const site = decodeKunSessionToken(token)
    if (!site) {
      return '用户未登录'
    }

    const revokeConfirmed = await deleteKunTokenSessionIfCurrent(
      site.uid,
      site.jti,
      token
    ).then(
      () => true,
      (error) => {
        kunLog(
          'auth.session_revoke_failed',
          { reason: 'logout', uid: site.uid },
          error
        )
        return false
      }
    )

    return { message: '退出登录成功', revokeConfirmed }
  }
})
