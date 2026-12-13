import * as z from 'zod'
import { INT4_MAX } from '~/constants/db-limits'
import { kunInt } from './primitives'
import {
  kunUsernameRegex,
  kunPasswordRegex,
  kunValidMailConfirmCodeRegex
} from '~/utils/validate'
import { isKunWhitelistedEmailDomain } from '~/constants/email/whitelist'
import { captchaVerifyTokenSchema } from './captcha'
import { loginIdentifierSchema, newEmailSchema } from './identifier'
import { secondFactorCodeSchema } from './secondFactor'

const kunWhitelistedEmailDomainMessage =
  '暂不支持该邮箱服务商，请使用列表中的常见邮箱注册'

export const loginSchema = z.object({
  name: loginIdentifierSchema,
  password: z.string().trim().regex(kunPasswordRegex, {
    message:
      '非法的密码格式，密码的长度为 6 到 1007 位，必须包含至少一个英文字符和一个数字，可以选择性的包含 @!#$%^&*()_-+=\\/ 等特殊字符'
  }),
  captcha: captchaVerifyTokenSchema
})

export const registerSchema = z
  .object({
    name: z.string().regex(kunUsernameRegex, {
      message: '非法的用户名，用户名为 1~17 位任意字符'
    }),
    email: newEmailSchema,
    code: z.string().regex(kunValidMailConfirmCodeRegex, {
      message: '非法的邮箱验证码，验证码为 6 位数字'
    }),
    password: z.string().trim().regex(kunPasswordRegex, {
      message:
        '非法的密码格式，密码的长度为 6 到 1007 位，必须包含至少一个英文字符和一个数字，可以选择性的包含 @!#$%^&*()_-+=\\/ 等特殊字符'
    })
  })
  .refine((data) => isKunWhitelistedEmailDomain(data.email), {
    path: ['email'],
    message: kunWhitelistedEmailDomainMessage
  })

export const sendRegisterEmailVerificationCodeSchema = z
  .object({
    name: z.string().regex(kunUsernameRegex, {
      message: '非法的用户名，用户名为 1~17 位任意字符'
    }),
    email: newEmailSchema,
    captcha: captchaVerifyTokenSchema
  })
  .refine((data) => isKunWhitelistedEmailDomain(data.email), {
    path: ['email'],
    message: kunWhitelistedEmailDomainMessage
  })

const kunUnsubscribeLinkInvalidMessage =
  '退订链接无效, 请您登录后在用户设置页面取消邮件订阅'

// 退订链接带的参数: 用户 id 加对它的签名 (server/mail/unsubscribeToken.ts)。对象本身与每个
// 字段都带同一句文案: 缺字段、类型不对、取值不对 (含改用签名之前的旧链接带来的邮箱与验证码)
// 都只回这一句, 不漏出兜底文案
export const disableEmailNoticeSchema = z.object(
  {
    uid: kunInt(1, INT4_MAX, kunUnsubscribeLinkInvalidMessage),
    token: z
      .string({ message: kunUnsubscribeLinkInvalidMessage })
      .length(32, { message: kunUnsubscribeLinkInvalidMessage })
  },
  { message: kunUnsubscribeLinkInvalidMessage }
)

export const verifyLogin2FASchema = secondFactorCodeSchema
