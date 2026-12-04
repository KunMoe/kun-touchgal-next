import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { kunSiteOrigin } from '~/config/env.public'
import { kunMoyuMoe } from '~/config/moyu-moe'
import {
  kunEmailButton,
  kunEmailCode,
  kunEmailEyebrow,
  kunEmailFootnote,
  kunEmailHeading,
  kunEmailNotYou,
  kunEmailText,
  renderKunEmail
} from '~/constants/email/layout'
import { getCurrentSiteYear } from '~/utils/time'

// 每一种积木都用上的一封邮件
const html = renderKunEmail({
  title: '窗口名',
  body: [
    kunEmailEyebrow('标记'),
    kunEmailHeading('标题'),
    kunEmailText('正文'),
    kunEmailCode('A7XK02Q'),
    kunEmailButton('https://www.example.com/x?a=1&amp;b=2', '按钮'),
    kunEmailNotYou('补充说明')
  ],
  footer: [kunEmailFootnote('落款')]
})

describe('邮件外壳 renderKunEmail', () => {
  it('logo 是本站源下的 PNG (桌面版 Outlook 不显示 WebP), public/ 里有这个文件', () => {
    const src = /<img src="([^"]*)"/.exec(html)?.[1] ?? ''

    expect(src).toBe(`${kunSiteOrigin()}/apple-touch-icon.png`)
    expect(
      fs.existsSync(path.join(process.cwd(), 'public', path.basename(src)))
    ).toBe(true)
  })

  it('logo 写了替代文字与宽高', () => {
    expect(html).toMatch(
      new RegExp(
        `<img [^>]*width="\\d+" height="\\d+" alt="${kunMoyuMoe.titleShort}"`
      )
    )
  })

  it('版式不用 class, 不用邮件客户端不认的 flex / grid', () => {
    expect(html).not.toMatch(/\sclass=/)
    expect(html).not.toMatch(/display:\s*(inline-)?(flex|grid)/)
  })

  it('正文的积木按给的顺序出现, 落款在正文之后、版权行之前', () => {
    const order = [
      '标记',
      '标题',
      '正文',
      'A7XK02Q',
      '按钮',
      '不是您本人操作?',
      '补充说明',
      '落款',
      `© ${getCurrentSiteYear()} ${kunMoyuMoe.titleShort}`
    ].map((part) => html.indexOf(part))

    expect(order.every((index) => index > 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('没有落款时版权行照常出现', () => {
    expect(renderKunEmail({ title: '窗口名', body: [] })).toContain(
      `© ${getCurrentSiteYear()} ${kunMoyuMoe.titleShort}`
    )
  })

  it('验证码的等宽字体写在 <code> 上, 给 Outlook 的 !important 字体规则没有点它的名', () => {
    // 第一个条件注释是 <head> 里的那一块
    const msoHead = html.slice(
      html.indexOf('<!--[if mso]>'),
      html.indexOf('<![endif]-->')
    )
    const msoSelectors = (/<style>\s*([^{]*)\{/.exec(msoHead)?.[1] ?? '')
      .split(',')
      .map((selector) => selector.trim())

    expect(msoSelectors).toContain('p')
    expect(msoSelectors).not.toContain('code')
    expect(html).toMatch(/<code style="font-family: Consolas,[^"]*">A7XK02Q</)
  })

  it('只给 Outlook 看的条件注释成对出现', () => {
    const opens = html.split('<!--[if mso]>').length - 1
    const closes = html.split('<![endif]-->').length - 1

    expect(opens).toBe(3)
    expect(closes).toBe(opens)
  })

  it('按钮把收到的 href 原样放进属性, 整个按钮是一个链接', () => {
    expect(html).toMatch(
      /<a href="https:\/\/www\.example\.com\/x\?a=1&amp;b=2"[^>]*>按钮<\/a>/
    )
  })
})
