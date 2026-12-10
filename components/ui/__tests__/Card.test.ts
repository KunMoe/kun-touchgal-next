import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Card, CardBody, KunCardLink } from '../Card'

const classOf = (markup: string) => markup.match(/class="([^"]*)"/)![1]

describe('Card 族的标记', () => {
  it('普通卡片是 tabindex -1 的 div (照 v2)', () => {
    const markup = renderToStaticMarkup(createElement(Card, { id: 'c' }, 'kun'))
    expect(markup).toMatch(/^<div tabindex="-1" id="c" class="/)
  })

  it('isPressable 的卡片是 type=button 的 button, 可 Tab 到', () => {
    const markup = renderToStaticMarkup(
      createElement(
        Card,
        { isPressable: true, onPress: () => undefined },
        'kun'
      )
    )
    expect(markup).toMatch(/^<button type="button" tabindex="0"/)
    expect(markup).toContain('role="button"')
  })

  it('整张卡片是链接的: 原生 <a>, 不带 v2 的 role="button" / tabindex', () => {
    const markup = renderToStaticMarkup(
      createElement(KunCardLink, { href: '/doc' }, 'kun')
    )
    expect(markup).toMatch(/^<a class="[^"]*" href="\/doc">kun<\/a>$/)
  })

  it('槽位的类与调用方的类合并时调用方胜出', () => {
    const markup = renderToStaticMarkup(
      createElement(CardBody, { className: 'p-0' }, 'kun')
    )
    expect(classOf(markup).split(' ')).toContain('p-0')
    expect(classOf(markup).split(' ')).not.toContain('p-3')
  })
})
