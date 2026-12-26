import { kunSiteOrigin } from '~/config/env.public'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { escapeHtml } from '~/utils/escapeHtml'
import {
  kunEmailButton,
  kunEmailHeading,
  kunEmailNotYou,
  kunEmailText,
  renderKunEmail
} from './layout'

// 账号安全事件发生之后发给本人的通知 (server/mail/securityNotice.ts 发信)。这张表的键就是要发信的
// 事件: 策略表 KUN_SECURITY_POLICY 的 notify 与它按类型对账, 多一个或少一个都编译不过。
// 与别的安全类邮件一样不写请求的 IP 与时间 (2026-12-05 裁定)

interface SecurityNoticeText {
  title: string
  what: string
  // 收件人没有做过这件事时怎么办
  notYou: string
  // 带「重置密码」按钮。后台可能连邮箱一起改了, 收件人的地址那时已经找不回这个账号
  canReset: boolean
}

const site = kunMoyuMoe.titleShort

// 管理员代为操作的两封也用这一句, 所以不写「本人操作」
const EXPECTED = '如果您知道这次变更, 忽略这封邮件即可。'

// 重置密码不动 2FA (app/api/forgot/reset): 对方挂上的两步验证只能由管理员关闭
const FOREIGN_TWO_FACTOR =
  '重置之后, 如果登录时要求两步验证而您没有启用过它, 请联系管理员关闭。'

const SECURITY_NOTICES = {
  'password-changed': {
    title: '密码已修改',
    what: `您的 ${site} 账户密码已被修改, 所有设备上的登录都已退出。`,
    notYou: `请尽快重置密码。${FOREIGN_TWO_FACTOR}`,
    canReset: true
  },
  'password-reset': {
    title: '密码已重置',
    what: `您的 ${site} 账户密码已通过邮件里的重置链接重新设置, 所有设备上的登录都已退出。`,
    notYou: `重置链接只会发到这个邮箱, 对方很可能能看到您的邮件。请先修改邮箱本身的密码, 再重置 ${site} 的密码。${FOREIGN_TWO_FACTOR}`,
    canReset: true
  },
  '2fa-enabled': {
    title: '两步验证已启用',
    what: `您的 ${site} 账户已启用两步验证, 其它设备上的登录都已退出。之后登录时需要输入身份验证器里的验证码。`,
    notYou:
      '请尽快重置密码, 所有设备上的登录会随之退出; 重置密码不会关闭两步验证, 还需要联系管理员关闭。',
    canReset: true
  },
  '2fa-disabled': {
    title: '两步验证已关闭',
    what: `您的 ${site} 账户已关闭两步验证, 其它设备上的登录都已退出。之后登录只需要密码。`,
    notYou:
      '请尽快重置密码, 所有设备上的登录会随之退出; 重新登录之后, 请再次启用两步验证。',
    canReset: true
  },
  '2fa-disabled-by-admin': {
    title: '两步验证已由管理员关闭',
    what: `管理员关闭了您 ${site} 账户的两步验证, 所有设备上的登录都已退出。之后登录只需要密码。`,
    notYou: '如果您没有向管理员请求过这项操作, 请尽快重置密码并联系管理员。',
    canReset: true
  },
  'admin-credentials-changed': {
    title: '密码或邮箱已由管理员更改',
    what: `管理员更改了您 ${site} 账户的密码或邮箱, 所有设备上的登录都已退出。`,
    notYou: '如果您没有向管理员请求过这项操作, 请尽快联系管理员。',
    canReset: false
  }
} as const satisfies Record<string, SecurityNoticeText>

export type KunSecurityNoticeEvent = keyof typeof SECURITY_NOTICES

export const renderSecurityNotice = (
  event: KunSecurityNoticeEvent
): { subject: string; html: string; plain: string } => {
  const notice: SecurityNoticeText = SECURITY_NOTICES[event]
  const resetUrl = `${kunSiteOrigin()}/auth/forgot`
  // 页脚「联系我们」的同一个地址: 被挡在账号外面的人也打得开
  const contactUrl = kunMoyuMoe.domain.discord_group

  return {
    subject: `${site} - ${notice.title}`,
    html: renderKunEmail({
      title: `${site} ${notice.title}`,
      body: [
        kunEmailHeading(notice.title),
        kunEmailText(notice.what),
        kunEmailText(EXPECTED),
        kunEmailNotYou(
          `${notice.notYou}管理员可以在 <a href="${escapeHtml(contactUrl)}" target="_blank">官方 Discord 服务器</a> 联系到。`
        ),
        ...(notice.canReset
          ? [kunEmailButton(escapeHtml(resetUrl), '重置密码')]
          : [])
      ]
    }),
    plain: [
      `${notice.what}${EXPECTED}`,
      `不是您本人操作? ${notice.notYou}`,
      ...(notice.canReset ? [`重置密码: ${resetUrl}`] : []),
      `联系管理员 (官方 Discord 服务器): ${contactUrl}`
    ].join('\n\n')
  }
}
