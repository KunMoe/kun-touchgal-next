import { createHmac, timingSafeEqual } from 'crypto'
import { kunSiteOrigin } from '~/config/env.public'
import { kunUnsubscribePageUrl } from '~/constants/email/campaign'

// 群发邮件里退订链接的能力令牌: 对 uid 的 HMAC, 不落任何存储。它不过期、不会被下一次群发
// 覆盖, 链接里也不带邮箱。退订是单向且幂等的 (登录后可以在设置页重新开启), 所以令牌不需要
// 撤销, 被转发出去的后果只是有人替收件人关掉了通知; 换密钥则全部作废。
// 长度与 validations/auth.ts 的 disableEmailNoticeSchema 一致
const TOKEN_LENGTH = 32

const getUnsubscribeSecret = () => {
  const secret = process.env.KUN_EMAIL_UNSUBSCRIBE_SECRET
  if (!secret) {
    throw new Error('KUN_EMAIL_UNSUBSCRIBE_SECRET is not configured')
  }
  return secret
}

export const signUnsubscribeToken = (uid: number) =>
  createHmac('sha256', getUnsubscribeSecret())
    .update(`email-unsubscribe:v1:${uid}`)
    .digest('base64url')
    .slice(0, TOKEN_LENGTH)

export const verifyUnsubscribeToken = (uid: number, token: string) => {
  const expected = Buffer.from(signUnsubscribeToken(uid))
  const given = Buffer.from(token)
  // timingSafeEqual 遇到长度不等的输入会抛错, 先比长度
  return given.length === expected.length && timingSafeEqual(given, expected)
}

const withUnsubscribeToken = (address: string, uid: number) => {
  const url = new URL(address)
  url.searchParams.set('u', String(uid))
  url.searchParams.set('t', signUnsubscribeToken(uid))
  return url.toString()
}

// 正文里的退订链接: 打开退订页, 要再按一次按钮
export const createUnsubscribeUrl = (uid: number) =>
  withUnsubscribeToken(kunUnsubscribePageUrl(), uid)

// 群发邮件的一键退订头 (RFC 8058): 邮箱据此在界面上给出「退订」, 由它的服务器直接 POST 到这个
// 地址。地址必须是收 POST 的接口, 不能填退订页。两个头都要在 DKIM 签名里 (Postal 会签)
export const createUnsubscribeHeaders = (uid: number) => ({
  'List-Unsubscribe': `<${withUnsubscribeToken(
    `${kunSiteOrigin()}/api/auth/email-notice/one-click`,
    uid
  )}>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
})
