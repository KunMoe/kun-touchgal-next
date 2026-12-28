import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunUnsubscribePageUrl } from '~/constants/email/campaign'
import { kunZodErrorText } from '~/validations/errorMap'
import { disableEmailNoticeSchema } from '~/validations/auth'
import { disableEmailNoticeByToken } from '../_disable'

// 群发邮件 List-Unsubscribe 头指向的地址 (RFC 8058, 由 server/mail/unsubscribeToken.ts 拼出)。
// 收件人在邮箱里点「退订」, 由邮箱服务商的服务器替他 POST 过来: 不带 cookie、Origin 与自定义头,
// 所以它在 middleware/_csrf.ts 的豁免表里, 凭证只有地址里的令牌。请求体固定是
// List-Unsubscribe=One-Click, 不带信息, 不读。
// 应答不得是重定向; 服务商只看状态码, 所以链接无效回 400, 不照站内的约定以 200 回文案
export const POST = kunRoute.post({
  auth: 'public',
  handler: async ({ req }) => {
    const query = new URL(req.url).searchParams
    const parsed = disableEmailNoticeSchema.safeParse({
      uid: query.get('u'),
      token: query.get('t')
    })
    const result = parsed.success
      ? await disableEmailNoticeByToken(parsed.data.uid, parsed.data.token)
      : kunZodErrorText(parsed.error)
    return typeof result === 'string'
      ? NextResponse.json(result, { status: 400 })
      : result
  }
})

// 不支持一键退订的邮件客户端把同一个地址当普通链接打开 (RFC 2369): 转到要按一次按钮的退订页。
// 邮件扫描器会预取链接, 所以 GET 不退订
export const GET = kunRoute.get({
  auth: 'public',
  handler: ({ req }) =>
    NextResponse.redirect(
      `${kunUnsubscribePageUrl()}${new URL(req.url).search}`
    )
})
