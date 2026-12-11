import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Tooltip } from '../Tooltip'
import { withChildren } from './markup'
import type { TooltipProps } from '../Tooltip'

// 服务端只看触发器上克隆进去的属性与「提示不出」; 悬停、焦点、Esc 与定位在浏览器里核对 (浮层行为基线)
const render = (
  props: Omit<TooltipProps, 'children' | 'content'>,
  child = createElement('span', null, '触发器')
) =>
  renderToStaticMarkup(
    withChildren(Tooltip, { content: '提示', ...props }, child)
  )

describe('Tooltip', () => {
  it('不加包裹元素: 触发器原样输出, 补上 tabIndex 0 (照 v2, 非交互的触发器也能 Tab 到)', () => {
    expect(render({})).toBe('<span tabindex="0">触发器</span>')
  })

  it('子元素自己写的 tabIndex 优先', () => {
    expect(render({}, createElement('span', { tabIndex: -1 }, '触发器'))).toBe(
      '<span tabindex="-1">触发器</span>'
    )
  })

  it('禁用时不补 tabIndex, 也不出提示', () => {
    expect(render({ isDisabled: true, isOpen: true })).toBe(
      '<span>触发器</span>'
    )
  })

  it('开着也不在服务端渲染提示 (OverlayContainer 在服务端返回 null), 触发器照 v2 指向提示的 id', () => {
    const markup = render({ isOpen: true })
    expect(markup).not.toContain('role="tooltip"')
    expect(markup).not.toContain('提示')
    expect(markup).toMatch(
      /^<span tabindex="0" aria-describedby="[^"]+">触发器<\/span>$/
    )
  })

  it('子元素自己的属性与类名保留', () => {
    expect(
      render(
        {},
        createElement('p', { className: 'kun', 'data-x': '1' }, '触发器')
      )
    ).toBe('<p class="kun" data-x="1" tabindex="0">触发器</p>')
  })
})
