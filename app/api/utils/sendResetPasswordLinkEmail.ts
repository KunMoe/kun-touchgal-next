import { randomUUID } from 'crypto'
import { sendKunEmail } from '~/server/mail/sendKunEmail'
import { setKv, setKvIfAbsent } from '~/lib/redis'
import { kunSiteOrigin } from '~/config/env.public'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { createKunResetPasswordEmailTemplate } from '~/constants/email/verify-templates'

export const FORGOT_PASSWORD_RESET_TTL_SECONDS = 30 * 60

export const createForgotPasswordResetKey = (token: string) =>
  `forgot:reset:${token}`

export type ForgotPasswordResetPayload = {
  uid: number
  email: string
}

// 只占邮箱的冷却; IP 的那条由路由在查人之前占 (app/api/forgot/request/route.ts)。
// 一次 SET NX, 不要改回先查后写: 并发的请求会一起通过, 一人收到好几封。
// 键与验证码邮件 (sendVerificationCodeEmail.ts) 的是同一个: 库里存的是注册时的大小写, 这里取小写
export const sendResetPasswordLinkEmail = async (
  uid: number,
  email: string
) => {
  if (!(await setKvIfAbsent(`limit:email:${email.toLowerCase()}`, '1', 60))) {
    return '您发送邮件的频率太快了, 请 60 秒后重试'
  }

  const token = randomUUID()
  const payload: ForgotPasswordResetPayload = { uid, email }

  await setKv(
    createForgotPasswordResetKey(token),
    JSON.stringify(payload),
    FORGOT_PASSWORD_RESET_TTL_SECONDS
  )

  const resetLink = `${kunSiteOrigin()}/auth/forgot/reset?token=${encodeURIComponent(token)}`

  return sendKunEmail({
    to: [email],
    subject: `${kunMoyuMoe.titleShort} - 重置密码`,
    tag: 'reset-password',
    html_body: createKunResetPasswordEmailTemplate(resetLink),
    plain_body: `我们收到了您重置密码的请求, 请在 30 分钟内访问此链接设置新密码: ${resetLink}`
  })
}
