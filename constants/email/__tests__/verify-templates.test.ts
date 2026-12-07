import { describe, expect, it } from 'vitest'
import { kunMoyuMoe } from '~/config/moyu-moe'
import {
  createKunResetPasswordEmailTemplate,
  createKunVerificationEmailTemplate
} from '~/constants/email/verify-templates'
import { getCurrentSiteYear } from '~/utils/time'

const countOf = (text: string, part: string) => text.split(part).length - 1

// 取出按钮的 href, 按浏览器读属性值的规则把实体还原
const buttonHrefOf = (html: string, label: string) => {
  const match = new RegExp(`<a href="([^"]*)"[^>]*>${label}</a>`).exec(html)
  if (!match) {
    throw new Error(`邮件里没有「${label}」按钮`)
  }
  return match[1]
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
}

const NOT_YOU = '不是您本人操作?'
const COPYRIGHT = `© ${getCurrentSiteYear()} ${kunMoyuMoe.titleShort}`

describe.each(['register', 'reset'] as const)('验证码邮件 %s', (type) => {
  it('验证码在邮件里只出现一次', () => {
    const html = createKunVerificationEmailTemplate(type, 'A7XK02Q')

    expect(countOf(html, 'A7XK02Q')).toBe(1)
  })

  it('验证码按文本进邮件, 其中的标签字符被转义', () => {
    const html = createKunVerificationEmailTemplate(type, '<b>&"1')

    expect(html).toContain('&lt;b&gt;&amp;&quot;1')
    expect(html).not.toContain('<b>&"1')
  })

  it('经共用外壳渲染, 带「不是本人操作」的结尾', () => {
    const html = createKunVerificationEmailTemplate(type, 'A7XK02Q')

    expect(html).toContain(NOT_YOU)
    expect(html).toContain(COPYRIGHT)
  })
})

describe('验证码邮件', () => {
  it('注册与改邮箱的说明不同, 收件人看得出验证码用在哪', () => {
    const register = createKunVerificationEmailTemplate('register', 'A7XK02Q')
    const reset = createKunVerificationEmailTemplate('reset', 'A7XK02Q')

    expect(register).toContain('完成注册')
    expect(register).not.toContain('确认新邮箱')
    expect(reset).toContain('确认新邮箱')
    expect(reset).not.toContain('完成注册')
  })
})

describe('重置密码邮件', () => {
  it('带查询参数的重置链接放进按钮, 点开读回的还是原链接', () => {
    const link =
      'https://www.example.com/auth/forgot/reset?token=0b5d7b0c-3a51&from=mail'

    const html = createKunResetPasswordEmailTemplate(link)

    expect(html).toContain(
      'href="https://www.example.com/auth/forgot/reset?token=0b5d7b0c-3a51&amp;from=mail"'
    )
    expect(buttonHrefOf(html, '设置新密码')).toBe(link)
  })

  it('链接里的引号与尖括号出不了 href', () => {
    const hostile = `https://www.example.com/reset?x="><script>alert(1)</script>&y='`

    const html = createKunResetPasswordEmailTemplate(hostile)

    expect(html).not.toContain('<script>')
    expect(buttonHrefOf(html, '设置新密码')).toBe(hostile)
  })

  it('经共用外壳渲染, 带「不是本人操作」的结尾', () => {
    const html = createKunResetPasswordEmailTemplate('https://www.example.com')

    expect(html).toContain(NOT_YOU)
    expect(html).toContain(COPYRIGHT)
  })
})
