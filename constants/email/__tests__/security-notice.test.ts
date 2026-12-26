import { describe, expect, it } from 'vitest'
import { kunSiteOrigin } from '~/config/env.public'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { renderSecurityNotice } from '~/constants/email/security-notice'
import { getCurrentSiteYear } from '~/utils/time'

const RESET_URL = `${kunSiteOrigin()}/auth/forgot`
const CONTACT_URL = kunMoyuMoe.domain.discord_group

const EVENTS = [
  ['password-changed', '密码已修改'],
  ['password-reset', '密码已重置'],
  ['2fa-enabled', '两步验证已启用'],
  ['2fa-disabled', '两步验证已关闭'],
  ['2fa-disabled-by-admin', '两步验证已由管理员关闭'],
  ['admin-credentials-changed', '密码或邮箱已由管理员更改']
] as const

describe.each(EVENTS)('安全通知 %s', (event, title) => {
  const { subject, html, plain } = renderSecurityNotice(event)

  it('主题与标题说清发生了什么', () => {
    expect(subject).toBe(`${kunMoyuMoe.titleShort} - ${title}`)
    expect(html).toContain(`>${title}</h1>`)
  })

  it('经共用外壳渲染, 写着不是本人操作时怎么办、去哪里找管理员', () => {
    expect(html).toContain('不是您本人操作?')
    expect(html).toContain(`href="${CONTACT_URL}"`)
    expect(html).toContain(`© ${getCurrentSiteYear()} ${kunMoyuMoe.titleShort}`)
    expect(plain).toContain('不是您本人操作?')
    expect(plain).toContain(CONTACT_URL)
  })

  // 后台可能连邮箱一起改了: 收件的旧地址找不回账号, 不给一个走不通的按钮
  it('除了管理员改密码 / 邮箱, 都带重置密码的入口', () => {
    const canReset = event !== 'admin-credentials-changed'

    expect(html.includes(`href="${RESET_URL}"`)).toBe(canReset)
    expect(plain.includes(RESET_URL)).toBe(canReset)
  })
})

describe('安全通知', () => {
  // 重置密码不动 2FA: 不写出来的话, 对方挂上两步验证之后, 本人重置了密码仍然登不进去
  it.each(['password-changed', 'password-reset', '2fa-enabled'] as const)(
    '%s: 写明两步验证要找管理员关闭',
    (event) => {
      expect(renderSecurityNotice(event).plain).toMatch(
        /两步验证.*联系管理员关闭/
      )
    }
  )
})
