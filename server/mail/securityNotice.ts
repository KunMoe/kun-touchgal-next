import { after } from 'next/server'
import { prisma } from '~/prisma/index'
import { kunLog } from '~/lib/log.server'
import { renderSecurityNotice } from '~/constants/email/security-notice'
import { sendKunEmail } from './sendKunEmail'
import type { KunSecurityNoticeEvent } from '~/constants/email/security-notice'

const NOTICE_TAG = 'security-notice'

const sendSecurityNotice = async (
  uid: number,
  event: KunSecurityNoticeEvent,
  email?: string
) => {
  try {
    const to =
      email ??
      (await prisma.orm.public.user.where({ id: uid }).select('email').first())
        ?.email
    if (!to) {
      return
    }

    const { subject, html, plain } = renderSecurityNotice(event)
    // 发不出去由 sendKunEmail 记 email.send_failed
    await sendKunEmail({
      to: [to],
      subject,
      tag: NOTICE_TAG,
      html_body: html,
      plain_body: plain
    })
  } catch (error) {
    kunLog('email.send_failed', { tag: NOTICE_TAG }, error)
  }
}

// 告诉本人账号发生了一次安全事件。应答发完之后才查收件人、发信 (应答是 500 时也照样执行), 失败
// 只记日志: 变更已经生效, 不因为一封信回失败。只能在请求里调 (after 的前提)。
// email 是收件地址, 不传就取账号当前的邮箱; 这次变更改了邮箱的, 必须传变更之前的那个
export const scheduleSecurityNotice = (
  uid: number,
  event: KunSecurityNoticeEvent,
  email?: string
) => after(() => sendSecurityNotice(uid, event, email))
