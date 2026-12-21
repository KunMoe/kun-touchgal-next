import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { forgotPasswordRequestSchema } from '~/validations/forgot'
import { sendResetPasswordLinkEmail } from '~/app/api/utils/sendResetPasswordLinkEmail'
import { getRemoteIp } from '~/lib/http/getRemoteIp'
import { findUserByEmailForReset } from '~/server/identity/lookup'
import { setKvIfAbsent } from '~/lib/redis'
import { checkKunCaptchaExist } from '~/app/api/utils/verifyKunCaptcha'

const requestReset = async (
  input: z.infer<typeof forgotPasswordRequestSchema>,
  headers: Headers
) => {
  const captchaValid = await checkKunCaptchaExist(input.captcha)
  if (!captchaValid) {
    return '人机验证无效, 请完成人机验证'
  }

  // IP 的冷却在查人之前占, 有没有这个账号都占 (一次 SET NX, 并发的请求只有一个往下走)。
  // 先 IP 后邮箱, 与验证码邮件同序: 自己还在冷却里的 IP 碰不到别人邮箱的冷却
  if (!(await setKvIfAbsent(`limit:ip:${getRemoteIp(headers)}`, '1', 60))) {
    return '您发送邮件的频率太快了, 请 60 秒后重试'
  }

  const user = await findUserByEmailForReset(input.email)

  if (!user) {
    return
  }

  const result = await sendResetPasswordLinkEmail(user.id, user.email)
  if (result) {
    return result
  }
}

export const POST = kunRoute.post({
  auth: 'public',
  input: forgotPasswordRequestSchema,
  handler: async ({ req, input }) => {
    const response = await requestReset(input, req.headers)
    if (typeof response === 'string') {
      return response
    }

    return {}
  }
})
