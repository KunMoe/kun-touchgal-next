import { createHash } from 'crypto'
import { getKv } from '~/lib/redis'
import { kunLog } from '~/lib/log.server'
import { reserveAttempt, settleSuccess } from '~/server/auth/attemptBudget'
import { isEmailCodeFromThisBrowser } from './emailCodeBrowser'
import type { BudgetDimension } from '~/server/auth/attemptBudget'

// 邮箱验证码 (注册、改邮箱) 的校验。6 位数字只有 10^6 种, 所以每个发出的验证码最多猜
// EMAIL_CODE_MAX_ATTEMPTS 次: 先原子预留一次、再比对, 猜对了把计数清掉。净效果是只计失败 ——
// 验证码对了、别的字段错了要重填时 (改邮箱的密码、注册的用户名), 同一个码会被交上来好几次。
// 次数用完这个码就作废, 猜对也不认, 要重新发送。校验通过不消费验证码, 由路由在事情办成之后删。
//
// 只有发起这个码的浏览器 (emailCodeBrowser) 才轮得到比对与计数: 计数是所有来猜的人共用的,
// 别的浏览器碰不到它, 就没法替人把码猜废。
//
// 计数的键带着验证码本身 (与邮箱一起取摘要): 重新发码就是一份新的计数, 发码处不用复位。
// 验证码所在的键是 guard: 预留的那一刻它仍是读到的这个码才计数。
// 不按 IP 分桶: 那等于每个 IP 各有一份额度, 换着 IP 猜就没有上限
export const EMAIL_CODE_MAX_ATTEMPTS = 5

// 验证码的有效期, 发码处用的就是这个值。计数的窗口取同一个值、从第一次猜起算, 所以计数
// 不会比验证码先过期。不要改成 expiresWithGuard: 它取的是 Redis TTL 四舍五入后的整秒, 计数
// 会比验证码早到期最多半秒, 掐着那一刻就又有五次
export const EMAIL_CODE_TTL_SECONDS = 10 * 60

const INVALID = '您的验证码无效, 请重新输入'
// 没有待验证的码与「不是这个浏览器发起的」是同一句: 不让人探出某个地址有没有码在等
const GONE = '验证码已失效, 请在当前浏览器重新发送验证码'
const EXHAUSTED = '验证码错误次数过多, 请重新发送验证码'
const UNAVAILABLE = '验证服务暂不可用, 请稍后重试'

type EmailCodeCheck = { ok: true } | { ok: false; message: string }

const fail = (message: string): EmailCodeCheck => ({ ok: false, message })

const attemptDims = (email: string, code: string): BudgetDimension[] => [
  {
    key: `auth:email-code:attempts:${createHash('sha256').update(`${email}\n${code}`).digest('hex')}`,
    limit: EMAIL_CODE_MAX_ATTEMPTS,
    windowSeconds: EMAIL_CODE_TTL_SECONDS
  }
]

export const verifyVerificationCode = async (
  email: string,
  userProvidedCode: string
): Promise<EmailCodeCheck> => {
  const storedCode = await getKv(email)

  // 归属不论有没有码都查 (没有码时查的是一个不存在的键): 两种情形的 Redis 往返次数相同,
  // 响应时间上也分不出某个地址有没有码在等
  const fromThisBrowser = await isEmailCodeFromThisBrowser(
    email,
    storedCode ?? ''
  )
  if (!storedCode || !fromThisBrowser) {
    return fail(GONE)
  }

  const dims = attemptDims(email, storedCode)
  let reservation
  try {
    reservation = await reserveAttempt(dims, {
      key: email,
      expected: storedCode
    })
  } catch (error) {
    kunLog('auth.dependency_failed', { stage: 'email_code_reserve' }, error)
    return fail(UNAVAILABLE)
  }
  if (!reservation.allowed) {
    // guard 不在或换了值: 读到的码在预留之前已经过期, 或被新发的码顶掉
    return fail(reservation.reason === 'exhausted' ? EXHAUSTED : GONE)
  }

  if (userProvidedCode !== storedCode) {
    // 刚用掉的是最后一次: 直接说要重新发送, 不让人对着一个已经作废的码重填
    return fail(reservation.remaining[0] > 0 ? INVALID : EXHAUSTED)
  }

  // 清不掉计数只是这个码此前的失败没被勾销, 不能因此判失败
  await settleSuccess(dims).catch((error) => {
    kunLog('auth.dependency_failed', { stage: 'email_code_settle' }, error)
  })
  return { ok: true }
}
