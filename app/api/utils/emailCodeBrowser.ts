import { createHash, randomBytes } from 'crypto'
import { cookies } from 'next/headers'
import { getKv, setKv } from '~/lib/redis'
import { kunCookieOptions } from '~/server/auth/cookieOptions'

// 邮箱验证码只认发起它的那个浏览器。发码时给浏览器种一个 HttpOnly 的随机值, Redis 里按
// 「邮箱 + 验证码」记下它的摘要; 校验时带不出这个值的请求既不比对、也不计数。
// 错误次数上限 (verifyVerificationCode) 是所有来猜的人共用的: 没有这一道, 知道邮箱的人就能
// 抢先把别人的码猜废。代价是换浏览器、换设备或清了 cookie 之后要重新发码。
//
// 每次发码都换一个新的随机值, 不沿用浏览器已有的: 沿用的话, 能往别人浏览器里塞 cookie 的人
// (比如同站的别的子域) 可以让别人的码绑到他知道的值上。所以同一个浏览器里只有最近发出的
// 那个码用得了
const EMAIL_CODE_BROWSER_COOKIE = 'kun-galgame-patch-moe-email-code-token'

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex')

const ownerKey = (email: string, code: string) =>
  `auth:email-code:owner:${digest(`${email}\n${code}`)}`

export const bindEmailCodeToBrowser = async (
  email: string,
  code: string,
  ttlSeconds: number
) => {
  const token = randomBytes(32).toString('base64url')
  await setKv(ownerKey(email, code), digest(token), ttlSeconds)

  const cookie = await cookies()
  cookie.set(EMAIL_CODE_BROWSER_COOKIE, token, kunCookieOptions(ttlSeconds))
}

export const isEmailCodeFromThisBrowser = async (
  email: string,
  code: string
) => {
  const cookie = await cookies()
  const token = cookie.get(EMAIL_CODE_BROWSER_COOKIE)?.value
  if (!token) {
    return false
  }
  return (await getKv(ownerKey(email, code))) === digest(token)
}
