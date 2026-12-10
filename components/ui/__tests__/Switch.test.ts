import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Switch } from '../Switch'
import { v2Slots } from '../v2/engine'
import { v2Toggle } from '../v2/toggle.gen'
import type { SwitchProps } from '../Switch'
import { openTag, shape } from './markup'

// 没有 DOM 测试层: 用服务端渲染的标记守住 v2 的 DOM 形状与可访问名的接线。
// 交互 (Space / 点击 / 焦点环 / ref.focus()) 在真浏览器里另外核对过
const render = (props: SwitchProps) =>
  renderToStaticMarkup(createElement(Switch, props))

describe('Switch', () => {
  it('只有 aria-label 时名字落在 input 上, 不写指向不存在元素的 aria-labelledby', () => {
    const html = render({ 'aria-label': '允许接收私信', size: 'lg' })
    const input = openTag(html, 'input')

    expect(input).toContain('role="switch"')
    expect(input).toContain('aria-label="允许接收私信"')
    expect(input).not.toContain('aria-labelledby')
    // 没有文字就没有 label 槽的 span
    expect(html.match(/<span/g)).toHaveLength(2)
  })

  it('有文字时 input 由文字所在的 span 命名', () => {
    const html = render({ children: '可信第一方' })
    const labelledBy = /aria-labelledby="([^"]+)"/.exec(openTag(html, 'input'))

    expect(labelledBy).not.toBeNull()
    expect(html).toContain(`id="${labelledBy?.[1]}"`)
    expect(html).toMatch(/>可信第一方<\/span><\/label>$/)
  })

  it('DOM 与 v2 一一对应, 槽位的类来自冻结表 (disableAnimation 恒为 false)', () => {
    const slots = v2Slots(v2Toggle, {
      size: 'lg',
      color: 'danger',
      isDisabled: false,
      disableAnimation: false
    })
    const html = render({
      'aria-label': '禁止注册',
      size: 'lg',
      color: 'danger',
      startContent: createElement('svg', { className: 'call-site' }),
      thumbIcon: createElement('svg', { className: 'call-site' })
    })

    expect(shape(html)).toEqual([
      `label ${slots.base}`,
      `  input ${slots.hiddenInput}`,
      `  span ${slots.wrapper}`,
      `    svg ${slots.startContent}`,
      `    span ${slots.thumb}`,
      `      svg ${slots.thumbIcon}`
    ])
    // v2 克隆图标: 宽高 1em, className 整个换成槽位的类 (调用点写的类不留)
    expect(html).not.toContain('call-site')
    expect(html.match(/<svg[^>]*width="1em" height="1em"/g)).toHaveLength(2)
    expect(openTag(html, 'span')).toContain('aria-hidden="true"')
  })

  it('选中写 data-selected, 禁用落到原生 disabled 与 base 的禁用类', () => {
    const disabled = v2Slots(v2Toggle, {
      isDisabled: true,
      disableAnimation: false
    })
    const html = render({
      'aria-label': 'AI 内容审核',
      isSelected: true,
      isDisabled: true
    })
    const label = openTag(html, 'label')

    expect(label).toContain('data-selected="true"')
    expect(label).toContain(`class="${disabled.base}"`)
    expect(openTag(html, 'input')).toMatch(/\sdisabled=""/)
    expect(openTag(html, 'input')).toMatch(/\schecked=""/)
  })
})
