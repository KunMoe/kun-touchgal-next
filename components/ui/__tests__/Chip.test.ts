import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Chip } from '../Chip'

type ChipProps = Parameters<typeof Chip>[0]
const html = (props: Omit<ChipProps, 'children'>, ...children: string[]) =>
  renderToStaticMarkup(createElement(Chip, props, ...children))

describe('Chip 的标记', () => {
  it('默认是 div, as="button" 是不写 type 的 button (照 v2)', () => {
    expect(html({}, 'kun')).toMatch(/^<div class="[^"]*"><span /)
    const button = html({ as: 'button' }, 'kun')
    expect(button).toMatch(/^<button class=/)
    expect(button).not.toContain('type=')
  })

  it('变体属性不落进 DOM, 其余属性落在根元素上', () => {
    const markup = html(
      {
        variant: 'flat',
        color: 'primary',
        size: 'sm',
        'aria-describedby': 'tip'
      } as ChipProps,
      'kun'
    )
    expect(markup).not.toMatch(/ (variant|color|size)=/)
    expect(markup).toMatch(/^<div [^>]*aria-describedby="tip"/)
  })

  it('startContent 排在内容之前, classNames.content 并进内容槽位', () => {
    const markup = renderToStaticMarkup(
      createElement(
        Chip,
        {
          startContent: createElement('svg', { 'data-start': '' }),
          classNames: { content: 'font-mono' }
        },
        'kun'
      )
    )
    expect(markup).toMatch(
      /<svg data-start=""><\/svg><span class="[^"]*font-mono[^"]*">kun<\/span>/
    )
  })

  it('onClose 时在内容之后渲染 v2 的关闭钮 (span role=button, 可 Tab 到)', () => {
    const markup = html({ onClose: () => undefined }, 'kun')
    expect(markup).toMatch(
      /kun<\/span><span role="button" tabindex="0" class="[^"]*" aria-label="移除"[^>]*><svg /
    )
    expect(html({}, 'kun')).not.toContain('aria-label="移除"')
  })
})
