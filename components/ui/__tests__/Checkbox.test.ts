import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { cn } from '~/utils/cn'
import { Checkbox, CheckboxGroup } from '../Checkbox'
import { v2Slots } from '../v2/engine'
import { v2Checkbox, v2CheckboxGroup } from '../v2/checkbox.gen'
import type { ReactNode } from 'react'
import type { CheckboxGroupProps, CheckboxProps } from '../Checkbox'
import { openTag, shape, withChildren } from './markup'

// 没有 DOM 测试层: 用服务端渲染的标记守住 v2 的 DOM 形状与可访问名的接线。
// 交互 (Space / 点击 / 焦点环 / 组里的增删) 在真浏览器里另外核对过
const render = (props: CheckboxProps) =>
  renderToStaticMarkup(createElement(Checkbox, props))

const renderGroup = (
  props: Omit<CheckboxGroupProps, 'children'>,
  children: ReactNode[]
) => renderToStaticMarkup(withChildren(CheckboxGroup, props, ...children))

const slots = v2Slots(v2Checkbox, {
  isDisabled: false,
  isInvalid: false,
  disableAnimation: false
})

describe('Checkbox', () => {
  it('DOM 与 v2 一一对应, 调用点的 className 并进 base (absolute 盖掉 relative)', () => {
    const html = render({
      'aria-label': '选择评论 12',
      className: 'absolute left-0 bottom-0'
    })

    expect(shape(html)).toEqual([
      `label ${cn(slots.base, 'absolute left-0 bottom-0')}`,
      `  input ${slots.hiddenInput}`,
      `  span ${slots.wrapper}`,
      `    svg ${slots.icon}`,
      '      polyline'
    ])
    expect(openTag(html, 'input')).toContain('aria-label="选择评论 12"')
    expect(openTag(html, 'input')).not.toContain('aria-labelledby')
  })

  it('有文字 (字符串或元素) 时由文字所在的 span 命名', () => {
    for (const children of [
      '包含简介',
      createElement('span', null, '我同意')
    ]) {
      const html = render({ children })
      const id = /aria-labelledby="([^"]+)"/.exec(openTag(html, 'input'))?.[1]

      expect(id).toBeTruthy()
      expect(openTag(html, `span id="${id}"`)).toContain(
        `class="${slots.label}"`
      )
      expect(openTag(html, 'input')).not.toContain('aria-label=')
    }
  })

  it('选中: data-selected, 对勾的 dashoffset 44 带延迟过渡; 未选中 66 不带', () => {
    const on = render({ children: '公开收藏夹', isSelected: true })
    const off = render({ children: '公开收藏夹', isSelected: false })

    expect(openTag(on, 'label')).toContain('data-selected="true"')
    expect(openTag(on, 'svg')).toContain('stroke-dashoffset="44"')
    expect(openTag(on, 'svg')).toContain(
      'style="transition:stroke-dashoffset 250ms linear 0.2s"'
    )
    expect(openTag(off, 'label')).not.toContain('data-selected')
    expect(openTag(off, 'svg')).toContain('stroke-dashoffset="66"')
    expect(openTag(off, 'svg')).not.toContain('style=')
  })

  it('禁用: 原生 disabled 与 base 的禁用类', () => {
    const html = render({ children: '立即删除旧图片', isDisabled: true })
    const disabled = v2Slots(v2Checkbox, {
      isDisabled: true,
      isInvalid: false,
      disableAnimation: false
    })

    expect(openTag(html, 'label')).toContain(`class="${disabled.base}"`)
    expect(openTag(html, 'input')).toMatch(/\sdisabled=""/)
  })

  it('半选 (表格的全选框): 横线换掉对勾, data-selected 与 data-indeterminate 都写, 勾选状态照旧', () => {
    for (const isSelected of [false, true]) {
      const html = render({
        'aria-label': '全选',
        isIndeterminate: true,
        isSelected
      })

      expect(shape(html)).toEqual([
        `label ${slots.base}`,
        `  input ${slots.hiddenInput}`,
        `  span ${slots.wrapper}`,
        `    svg ${slots.icon}`,
        '      line'
      ])
      expect(openTag(html, 'svg')).toBe(
        `<svg stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" class="${slots.icon}">`
      )
      expect(html).toContain('<line x1="21" x2="3" y1="12" y2="12">')
      expect(openTag(html, 'label')).toContain('data-selected="true"')
      expect(openTag(html, 'label')).toContain('data-indeterminate="true"')
      expect(/\schecked=""/.test(openTag(html, 'input'))).toBe(isSelected)
    }
    expect(render({ 'aria-label': '全选' })).not.toContain('data-indeterminate')
  })

  it('表格的行选择框: id 与 aria-labelledby 原样写在 input 上, 与 aria-label 并存', () => {
    const html = render({
      'aria-label': '选择',
      'aria-labelledby': 'row-check-1 row-header-1',
      id: 'row-check-1'
    })
    const input = openTag(html, 'input')

    expect(input).toContain('id="row-check-1"')
    expect(input).toContain('aria-label="选择"')
    expect(input).toContain('aria-labelledby="row-check-1 row-header-1"')
    expect(openTag(html, 'label')).not.toContain('id=')
  })
})

describe('Checkbox 的名字钉在类型上', () => {
  it('aria-labelledby 只能与 aria-label 同写; 没有名字编译不过', () => {
    // 直接调用组件取类型 (经 createElement 的钉子可能因为别的原因成立); 只定义不调用 (组件里有 hook)
    const rowCheck = { 'aria-labelledby': 'row-check-1 row-header-1' }
    const textAndRef = { ...rowCheck, children: '包含简介' }
    const pins = [
      () => Checkbox({ ...rowCheck, 'aria-label': '选择', id: 'row-check-1' }),
      () => Checkbox({ 'aria-label': '全选', isIndeterminate: true }),
      () => Checkbox({ children: '包含简介' }),
      // @ts-expect-error 没有名字
      () => Checkbox({ isIndeterminate: true }),
      // @ts-expect-error aria-labelledby 引用的自己要靠 aria-label 取名
      () => Checkbox(rowCheck),
      // @ts-expect-error 有可见文字时不另写 aria-labelledby
      () => Checkbox(textAndRef)
    ]
    expect(pins).toHaveLength(6)
  })
})

describe('CheckboxGroup', () => {
  it('组由标签命名, 勾选状态取自组的 value, 横排写在 wrapper 的 data-orientation', () => {
    const group = v2Slots(v2CheckboxGroup, {})
    const html = renderGroup(
      {
        label: '允许的 Scope',
        orientation: 'horizontal',
        value: ['openid'],
        onValueChange: () => undefined
      },
      ['openid', 'profile'].map((scope) =>
        withChildren(
          Checkbox,
          { key: scope, value: scope, isDisabled: scope === 'openid' },
          scope
        )
      )
    )
    const root = openTag(html, 'div')
    const labelId = /aria-labelledby="([^"]+)"/.exec(root)?.[1]
    const inputs = html.match(/<input[^>]*>/g) ?? []

    expect(root).toContain('role="group"')
    expect(openTag(html, `span id="${labelId}"`)).toContain(
      `class="${group.label}"`
    )
    expect(html).toContain(
      `<div class="${group.wrapper}" role="presentation" data-orientation="horizontal">`
    )
    expect(inputs).toHaveLength(2)
    expect(inputs[0]).toMatch(/\schecked=""/)
    expect(inputs[0]).toMatch(/\sdisabled=""/)
    expect(inputs[0]).toContain('value="openid"')
    expect(inputs[1]).not.toMatch(/\schecked=""/)
    expect(inputs[1]).toContain('value="profile"')
  })
})
