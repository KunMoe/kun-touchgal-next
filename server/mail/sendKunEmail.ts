import { kunServerEnv } from '~/config/env.server'
import { kunLog } from '~/lib/log.server'
import { kunOutboundFetch } from '~/lib/http/kunOutboundFetch'

export const SEND_EMAIL_TIMEOUT_MS = 15 * 1000
const SEND_EMAIL_ERROR = '邮件发送失败, 请稍后重试'

interface KunEmailPayload {
  to: string[]
  subject: string
  tag: string
  html_body: string
  plain_body: string
  // 另加的邮件头, 中继原样写进邮件。目前只有群发用它带一键退订头; 验证码等事务邮件不带
  headers?: Record<string, string>
}

// From 头的值: "站名" <地址>。站名只写在 From 里, 不另带 Sender: 收件箱的发件人一栏显示的是
// From, 作者与发送者是同一个信箱时也不该写 Sender (RFC 5322 3.6.2)。站名放进引号: 不加引号时
// 名字里的逗号会被中继拆成两个地址; 引号与反斜杠在引号里要转义, 直接去掉 (留着的话整个头解析
// 不了, 中继会把它原样发出去)。account 按约定是裸地址, 已经自带显示名的不再套一层
const formatMailFrom = (name: string, account: string) => {
  const displayName = name.replace(/["\\]/g, '').replace(/\s+/g, ' ').trim()
  if (!displayName || /[<>]/.test(account)) {
    return account
  }
  return `"${displayName}" <${account}>`
}

export const sendKunEmail = async (payload: KunEmailPayload) => {
  try {
    const { from, apiBase, account, password } = kunServerEnv.email()
    const res = await kunOutboundFetch(`${apiBase}/api/v1/send/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Server-API-Key': password,
        Authorization: `Bearer ${password}`
      },
      body: JSON.stringify({
        from: formatMailFrom(from, account),
        ...payload
      }),
      timeoutMs: SEND_EMAIL_TIMEOUT_MS
    })

    if (!res.ok) {
      // 中继的原始响应体不写进日志 (可能带收件地址), 只释放掉
      await res.body?.cancel()
      kunLog('email.send_failed', { tag: payload.tag, status: res.status })
      return SEND_EMAIL_ERROR
    }

    const r = await res.json()
    if (r.status === 'error') {
      // 只记中继的错误码 (如 Postal 的 NoRecipients), 不记 message
      kunLog('email.send_failed', {
        tag: payload.tag,
        relayStatus: 'error',
        relayCode: typeof r.data?.code === 'string' ? r.data.code : undefined
      })
      return SEND_EMAIL_ERROR
    }
  } catch (error) {
    kunLog('email.send_failed', { tag: payload.tag }, error)
    return SEND_EMAIL_ERROR
  }
}
