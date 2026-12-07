import { kunMoyuMoe } from '~/config/moyu-moe'
import { escapeHtml } from '~/utils/escapeHtml'
import {
  kunEmailButton,
  kunEmailCode,
  kunEmailHeading,
  kunEmailNotYou,
  kunEmailText,
  renderKunEmail
} from './layout'

const site = kunMoyuMoe.titleShort

const VERIFICATION_INTRO = {
  register: `感谢您注册 ${site}。请在页面提示时输入下面的验证码以完成注册:`,
  reset: `您正在更改 ${site} 账户的邮箱地址。请在页面提示时输入下面的验证码以确认新邮箱:`
}

export const createKunVerificationEmailTemplate = (
  type: 'register' | 'reset',
  code: string
) =>
  renderKunEmail({
    title: `${site} 验证码`,
    body: [
      kunEmailHeading('验证码'),
      kunEmailText(VERIFICATION_INTRO[type]),
      kunEmailCode(escapeHtml(code)),
      kunEmailText(
        '验证码 10 分钟内有效。为了保护您的账户, 请不要把它告诉任何人。'
      ),
      kunEmailNotYou('如果您没有进行相关操作, 忽略这封邮件即可。')
    ]
  })

export const createKunResetPasswordEmailTemplate = (resetLink: string) =>
  renderKunEmail({
    title: `${site} 重置密码`,
    body: [
      kunEmailHeading('重置密码'),
      kunEmailText(
        `我们收到了重置您 ${site} 账户密码的请求。请点击下面的按钮设置新密码:`
      ),
      kunEmailButton(escapeHtml(resetLink), '设置新密码'),
      kunEmailText(
        '重置链接 30 分钟内有效, 且只能使用一次。为了保护您的账户, 请不要把它转发给任何人。'
      ),
      kunEmailNotYou(
        '如果您没有请求重置密码, 忽略这封邮件即可, 您的密码不会改变。'
      )
    ]
  })
