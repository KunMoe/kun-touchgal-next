import { NextResponse } from 'next/server'
import { kunSiteOrigin } from '~/config/env.public'
import { kunMoyuMoe } from '~/config/moyu-moe'
import {
  kunEmailButton,
  kunEmailHeading,
  kunEmailNotYou,
  kunEmailText,
  renderKunEmail
} from '~/constants/email/layout'
import { escapeHtml } from '~/utils/escapeHtml'
import { sendKunEmail } from '~/app/api/utils/sendKunEmail'

export type EmailChangeRevertPayload = {
  uid: number
  oldEmail: string
  newEmail: string
  createdAt: string
}

export const createEmailChangeRevertKey = (token: string) =>
  `email-change-revert:${token}`

const createEmailChangeRevertLink = (token: string) => {
  return `${kunSiteOrigin()}/api/user/setting/email/revert?token=${encodeURIComponent(token)}`
}

const createEmailChangeNotificationTemplate = (
  oldEmail: string,
  newEmail: string,
  revertLink: string
) =>
  renderKunEmail({
    title: `${kunMoyuMoe.titleShort} 邮箱变更提醒`,
    body: [
      kunEmailHeading('邮箱变更提醒'),
      kunEmailText(
        `我们收到了将您的 ${kunMoyuMoe.titleShort} 账户邮箱从 <strong>${escapeHtml(oldEmail)}</strong> 更改为 <strong>${escapeHtml(newEmail)}</strong> 的请求。`
      ),
      kunEmailText('如果这是您本人操作, 忽略这封邮件即可。'),
      kunEmailNotYou(
        '请尽快点击下面的按钮撤销本次邮箱变更。撤销链接 24 小时内有效; 为了保护账户安全, 建议您同时修改密码并检查账户的 2FA 设置。'
      ),
      kunEmailButton(escapeHtml(revertLink), '撤销邮箱变更')
    ]
  })

// 经 sendKunEmail 发: 与其它发信同一个请求形状, 带 15 秒超时 (中继挂住时改邮箱请求不会一直挂着),
// 失败记 email.send_failed (只记状态与中继错误码, 不记响应体)
export const sendEmailChangeNotification = async (
  oldEmail: string,
  newEmail: string,
  token: string
) => {
  const revertLink = createEmailChangeRevertLink(token)
  const error = await sendKunEmail({
    to: [oldEmail],
    subject: `${kunMoyuMoe.titleShort} - 邮箱变更提醒`,
    tag: 'security-notice',
    html_body: createEmailChangeNotificationTemplate(
      oldEmail,
      newEmail,
      revertLink
    ),
    plain_body: `我们收到了将您的账户邮箱从 ${oldEmail} 更改为 ${newEmail} 的请求。如果不是您本人操作, 请在 24 小时内访问此链接撤销: ${revertLink}`
  })
  if (error) {
    return '发送旧邮箱安全通知失败, 请稍后重试'
  }
}

export const createEmailChangeRevertConfirmResponse = (
  token: string,
  oldEmail: string
) => {
  const safeToken = escapeHtml(token)
  const safeOldEmail = escapeHtml(oldEmail)

  return new NextResponse(
    `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>确认撤销邮箱变更</title>
  </head>
  <body style="font-family: system-ui, sans-serif; margin: 0; padding: 40px; background: #f4f4f5; color: #27272a">
    <main style="max-width: 560px; margin: 0 auto; background: #ffffff; padding: 32px; border-radius: 8px">
      <h1 style="font-size: 24px; margin: 0 0 16px 0">确认撤销邮箱变更</h1>
      <p style="line-height: 24px; margin: 0 0 24px 0">
        点击确认后, 账户邮箱将恢复为 ${safeOldEmail}。
      </p>
      <form method="post" action="/api/user/setting/email/revert">
        <input type="hidden" name="token" value="${safeToken}" />
        <button
          type="submit"
          style="background: #006fee; border: 0; color: #ffffff; cursor: pointer; padding: 12px 20px; border-radius: 8px; font-size: 16px"
        >
          确认撤销
        </button>
      </form>
    </main>
  </body>
</html>
    `,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8'
      }
    }
  )
}

export const createEmailChangeRevertResponse = (
  title: string,
  message: string,
  status = 200
) => {
  const safeTitle = escapeHtml(title)
  const safeMessage = escapeHtml(message)

  return new NextResponse(
    `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
  </head>
  <body style="font-family: system-ui, sans-serif; margin: 0; padding: 40px; background: #f4f4f5; color: #27272a">
    <main style="max-width: 560px; margin: 0 auto; background: #ffffff; padding: 32px; border-radius: 8px">
      <h1 style="font-size: 24px; margin: 0 0 16px 0">${safeTitle}</h1>
      <p style="line-height: 24px; margin: 0">${safeMessage}</p>
    </main>
  </body>
</html>
    `,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8'
      }
    }
  )
}
