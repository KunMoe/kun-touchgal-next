import { createHash, randomInt } from 'crypto'
import { bindEmailCodeToBrowser } from './emailCodeBrowser'
import { getRemoteIp } from '~/lib/http/getRemoteIp'
import { sendKunEmail } from '~/server/mail/sendKunEmail'
import { EMAIL_CODE_TTL_SECONDS } from './verifyVerificationCode'
import { setKv, setKvIfAbsent } from '~/lib/redis'
import { kunLog } from '~/lib/log.server'
import { reserveAttempt } from '~/server/auth/attemptBudget'
import { getKunSiteDayKey } from '~/utils/time'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { createKunVerificationEmailTemplate } from '~/constants/email/verify-templates'

// 每个信箱每个站点日最多发这么多个验证码。每个码能猜 5 次 (verifyVerificationCode), 绑定浏览器
// 挡不住发起人自己: 不设这一道, 盯着一个信箱每分钟发一个码、猜五次, 一天是 7200 次 (约 0.72%);
// 设了是 10 × 5 次 (约十万分之五)。
// 代价: 谁都能替别人把当天的名额发完 (10 次人机验证), 这个地址到站点日结束之前收不到验证码
const EMAIL_CODE_DAILY_SENDS = 10

export const sendVerificationCodeEmail = async (
  headers: Headers,
  email: string,
  type: 'register' | 'reset'
) => {
  const ip = getRemoteIp(headers)

  // 冷却各是一次 SET NX: 并发的请求只有一个占得到 (先查后写的话会一起通过)。先占 IP 再占
  // 邮箱: 自己还在冷却里的 IP 碰不到别人邮箱的冷却; 邮箱还在冷却时这个 IP 的名额照样用掉。
  // 邮箱的键取小写 (大小写不同是同一个信箱), 验证码自己的键仍是原样的邮箱。
  // 两个键与找回密码 (app/api/forgot/request/route.ts、sendResetPasswordLinkEmail.ts) 共用, 互相认
  if (
    !(await setKvIfAbsent(`limit:ip:${ip}`, '1', 60)) ||
    !(await setKvIfAbsent(`limit:email:${email.toLowerCase()}`, '1', 60))
  ) {
    return '您发送邮件的频率太快了, 请 60 秒后重试'
  }

  // 当天的名额排在冷却之后: 还在冷却里的请求不占名额。键带着站点日, 过了 0 点 (UTC+8) 就是
  // 一份新的计数, 窗口只管把旧的键回收掉; 邮箱取小写, 与冷却同一个口径。键里放的是邮箱的
  // 摘要: 这个键要留 24 小时, 长度不跟着交进来的邮箱走 (邮箱的长度上限在入口的 schema,
  // 这里不靠它)。发出去的码不论后来用没用上、邮件到没到都算一个: 码一生效就能被猜
  let reservation
  try {
    reservation = await reserveAttempt([
      {
        key: `auth:email-code:sends:${getKunSiteDayKey()}:${createHash('sha256').update(email.toLowerCase()).digest('hex')}`,
        limit: EMAIL_CODE_DAILY_SENDS,
        windowSeconds: 24 * 60 * 60
      }
    ])
  } catch (error) {
    // 数不了就不发
    kunLog(
      'auth.dependency_failed',
      { stage: 'email_code_send_reserve' },
      error
    )
    return '验证服务暂不可用, 请稍后重试'
  }
  if (!reservation.allowed) {
    return '该邮箱今天请求验证码的次数已达上限, 请明天再试'
  }

  // 6 位纯数字, 可以以 0 开头: randomInt 在 [0, 10^6) 上均匀, 不足 6 位的补前导 0。
  // 只有 10^6 种, 靠 verifyVerificationCode 的错误次数上限撑着, 两处要一起看
  const code = randomInt(1_000_000).toString().padStart(6, '0')

  // 先记下这个码归哪个浏览器, 再让它生效
  await bindEmailCodeToBrowser(email, code, EMAIL_CODE_TTL_SECONDS)
  await setKv(email, code, EMAIL_CODE_TTL_SECONDS)

  return sendKunEmail({
    to: [email],
    // 主题带验证码: 通知里不点开就看得到, 连着发的几封也不会因为主题相同被并进一个会话
    subject: `${code} 是您的 ${kunMoyuMoe.titleShort} 验证码`,
    tag: 'verification-code',
    html_body: createKunVerificationEmailTemplate(type, code),
    plain_body: `您的验证码是：${code}，10 分钟内有效`
  })
}
