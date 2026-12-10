import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Radio, RadioGroup } from '../Radio'
import { v2Slots } from '../v2/engine'
import { v2Radio, v2RadioGroup } from '../v2/radio.gen'
import type { RadioGroupProps } from '../Radio'
import { openTag, shape, textOf, withChildren } from './markup'

// 没有 DOM 测试层: 用服务端渲染的标记守住 v2 的 DOM 形状、命名与出错文案的接线。
// 交互 (方向键移动选中、Space、点击、焦点环) 在真浏览器里另外核对过
const render = (props: Omit<RadioGroupProps, 'children' | 'onValueChange'>) =>
  renderToStaticMarkup(
    withChildren(
      RadioGroup,
      { ...props, onValueChange: () => undefined },
      ...['galgame', 'patch'].map((value) =>
        withChildren(Radio, { key: value, value }, value)
      )
    )
  )

const radioSlots = (isInvalid: boolean) =>
  v2Slots(v2Radio, { isDisabled: false, isInvalid, disableAnimation: false })

describe('RadioGroup / Radio', () => {
  it('DOM 与 v2 一一对应; 组由标签命名; 只有选中项在 Tab 顺序里', () => {
    const group = v2Slots(v2RadioGroup, {})
    const radio = radioSlots(false)
    const html = render({ label: '请选择邮件模板', value: 'patch' })
    const root = openTag(html, 'div')
    const labelId = /aria-labelledby="([^"]+)"/.exec(root)?.[1]
    const inputs = html.match(/<input[^>]*>/g) ?? []
    const item = [
      `    label ${radio.base}`,
      `      input ${radio.hiddenInput}`,
      `      span ${radio.wrapper}`,
      `        span ${radio.control}`,
      `      div ${radio.labelWrapper}`,
      `        span ${radio.label}`
    ]

    expect(shape(html)).toEqual([
      `div ${group.base}`,
      `  span ${group.label}`,
      `  div ${group.wrapper}`,
      ...item,
      ...item
    ])
    expect(root).toContain('role="radiogroup"')
    expect(textOf(html, labelId ?? '')).toBe('请选择邮件模板')
    expect(inputs[0]).toContain('tabindex="-1"')
    expect(inputs[1]).toContain('tabindex="0"')
    expect(inputs[1]).toMatch(/\schecked=""/)
    expect(openTag(html, 'label')).not.toContain('data-selected')
    expect(html).toContain('data-selected="true"')
  })

  it('组的名字二选一: label 显示出来并命名; aria-label 不显示, 直接写在组上', () => {
    const group = v2Slots(v2RadioGroup, {})
    const html = render({ 'aria-label': '请选择资源的类别', value: 'galgame' })
    const root = openTag(html, 'div')

    expect(root).toContain('aria-label="请选择资源的类别"')
    expect(root).not.toContain('aria-labelledby')
    expect(shape(html).slice(0, 2)).toEqual([
      `div ${group.base}`,
      `  div ${group.wrapper}`
    ])
  })

  it('组的名字二选一钉在类型上: 两样都没有或两样都写编译不过', () => {
    // 直接调用组件取类型: 经 createElement 时少了必填的 children 也会报错, 钉子会因为别的原因成立。
    // 只定义不调用 (组件里有 hook)
    const props = {
      value: 'galgame',
      onValueChange: () => undefined,
      children: null
    }
    const both = {
      ...props,
      label: '请选择邮件模板',
      'aria-label': '请选择资源的类别'
    }
    const pins = [
      () => RadioGroup({ ...props, label: '请选择邮件模板' }),
      () => RadioGroup({ ...props, 'aria-label': '请选择资源的类别' }),
      // @ts-expect-error 没有名字
      () => RadioGroup(props),
      // @ts-expect-error label 与 aria-label 只能写一个
      () => RadioGroup(both)
    ]
    expect(pins).toHaveLength(4)
  })

  it('每个选项由自己的文字命名', () => {
    const html = render({ 'aria-label': '请选择资源的类别', value: '' })
    for (const input of html.match(/<input[^>]*>/g) ?? []) {
      const id = /aria-labelledby="([^"]+)"/.exec(input)?.[1]
      expect(textOf(html, id ?? '')).toMatch(/^(galgame|patch)$/)
    }
  })

  it('出错文案只在 isInvalid 且有文案时出现, 选项换成出错的类', () => {
    const group = v2Slots(v2RadioGroup, {})
    const invalid = render({
      'aria-label': '请选择资源的类别',
      value: '',
      isInvalid: true,
      errorMessage: '请选择资源的类别'
    })
    const valid = render({
      'aria-label': '请选择资源的类别',
      value: '',
      isInvalid: false,
      errorMessage: '请选择资源的类别'
    })

    expect(invalid).toContain(
      `class="${group.errorMessage}">请选择资源的类别</div>`
    )
    expect(openTag(invalid, 'div')).toContain('aria-invalid="true"')
    expect(invalid).toContain(`class="${radioSlots(true).label}"`)
    expect(valid).not.toContain('请选择资源的类别</div>')
    expect(valid).toContain(`class="${radioSlots(false).label}"`)
  })

  it('Radio 不在 RadioGroup 里时直接报错', () => {
    expect(() =>
      renderToStaticMarkup(withChildren(Radio, { value: 'x' }, 'x'))
    ).toThrow('Radio 只能放在 RadioGroup 里')
  })
})
