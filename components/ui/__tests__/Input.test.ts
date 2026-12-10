import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Input } from '../Input'
import { Textarea } from '../Textarea'
import { kunFieldAriaLabel, kunFieldPlacement } from '../textField'
import { v2Slots } from '../v2/engine'
import { v2Input } from '../v2/input.gen'
import type {
  ControllerRenderProps,
  UseFormRegisterReturn
} from 'react-hook-form'
import type { InputProps } from '../Input'

// 外观来自冻结的 v2 表, 这里不抄类名 (Tailwind 会扫测试文件), 期望值从同一张表按落点算出来;
// 看的是落点、DOM 顺序与属性有没有接对。与 v2 逐像素的对照在对照页上做
const render = (props: InputProps) =>
  renderToStaticMarkup(createElement(Input, props))

const openTag = (html: string, slot: string) =>
  new RegExp(`<[a-z]+ [^>]*data-slot="${slot}"[^>]*>`).exec(html)?.[0] ?? ''

const attr = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]

// 与 textField.tsx 传给表的取值相同 (没写的外观属性取表的缺省)
const slotsAt = (labelPlacement: 'outside' | 'outside-top') =>
  v2Slots(v2Input, {
    variant: undefined,
    size: undefined,
    fullWidth: undefined,
    isDisabled: false,
    isRequired: undefined,
    isInvalid: false,
    isClearable: false,
    isMultiline: false,
    labelPlacement,
    disableAnimation: false
  })

const registered: UseFormRegisterReturn<'name'> = {
  name: 'name',
  onChange: () => Promise.resolve(),
  onBlur: () => Promise.resolve(),
  ref: () => {}
}

const controlled = (
  value: string,
  disabled?: boolean
): ControllerRenderProps<{ email: string }, 'email'> => ({
  name: 'email',
  value,
  disabled,
  onChange: () => {},
  onBlur: () => {},
  ref: () => {}
})

describe('落点与读屏名', () => {
  it('有 label 一律 outside-top, 没有的照旧 outside', () => {
    expect(kunFieldPlacement(true)).toBe('outside-top')
    expect(kunFieldPlacement(false)).toBe('outside')
  })

  it('没有 label 时读屏名依次取 aria-label、placeholder, 都没有时是一个空格 (v2 的 safeAriaLabel)', () => {
    expect(kunFieldAriaLabel(true, undefined, '占位')).toBeUndefined()
    expect(kunFieldAriaLabel(true, '名字', '占位')).toBe('名字')
    expect(kunFieldAriaLabel(false, '名字', '占位')).toBe('名字')
    expect(kunFieldAriaLabel(false, undefined, '占位')).toBe('占位')
    expect(kunFieldAriaLabel(false, undefined, undefined)).toBe(' ')
  })
})

describe('Input 的 DOM', () => {
  it('有 label: 标签在 main-wrapper 之前、在框外, 取 outside-top 的类; label 的 for 指向输入框', () => {
    const html = render({ label: '邮箱', value: '' })
    const top = slotsAt('outside-top')
    // 两种落点的类确实不同, 下面的相等才有意义
    expect(top.label).not.toBe(slotsAt('outside').label)

    expect(html.indexOf('data-slot="label"')).toBeLessThan(
      html.indexOf('data-slot="main-wrapper"')
    )
    expect(html.split('data-slot="label"')).toHaveLength(2)
    expect(attr(openTag(html, 'label'), 'class')).toBe(top.label)
    expect(attr(openTag(html, 'main-wrapper'), 'class')).toBe(top.mainWrapper)
    expect(attr(openTag(html, 'base'), 'data-has-label')).toBe('true')

    const input = openTag(html, 'input')
    expect(attr(input, 'id')).toBe(attr(openTag(html, 'label'), 'for'))
    expect(input).not.toContain('aria-label=')
  })

  it('没有 label: 不画标签, 外层取 outside 的类, 读屏名取 placeholder', () => {
    const html = render({ placeholder: '搜索', value: '' })

    expect(html).not.toContain('data-slot="label"')
    expect(attr(openTag(html, 'base'), 'class')).toBe(slotsAt('outside').base)
    expect(attr(openTag(html, 'input'), 'aria-label')).toBe('搜索')
  })

  it('register() 展开: 非受控, 不渲染 value; defaultValue 给初值; 受控时渲染 value', () => {
    expect(
      attr(openTag(render({ label: 'L', ...registered }), 'input'), 'value')
    ).toBeUndefined()
    expect(
      attr(openTag(render({ defaultValue: '初值' }), 'input'), 'value')
    ).toBe('初值')
    expect(attr(openTag(render({ value: 'abc' }), 'input'), 'value')).toBe(
      'abc'
    )
  })

  it('Controller 的 {...field}: 受控; 带来的 disabled 按 isDisabled 处理', () => {
    const enabled = render({ label: 'L', ...controlled('a@b') })
    expect(attr(openTag(enabled, 'input'), 'value')).toBe('a@b')
    expect(openTag(enabled, 'input')).not.toMatch(/\sdisabled=""/)

    const disabled = render({ label: 'L', ...controlled('a@b', true) })
    expect(openTag(disabled, 'input')).toMatch(/\sdisabled=""/)
    expect(attr(openTag(disabled, 'base'), 'data-disabled')).toBe('true')
  })

  it('isReadOnly 带 aria-readonly 与 data-readonly; 原生 readOnly 只落 readonly', () => {
    const aria = render({ isReadOnly: true, label: 'L', value: '1' })
    expect(openTag(aria, 'input')).toMatch(/\sreadonly=""/i)
    expect(attr(openTag(aria, 'input'), 'aria-readonly')).toBe('true')
    expect(attr(openTag(aria, 'base'), 'data-readonly')).toBe('true')

    const native = render({ readOnly: true, value: 'SECRET' })
    expect(openTag(native, 'input')).toMatch(/\sreadonly=""/i)
    expect(attr(openTag(native, 'input'), 'aria-readonly')).toBeUndefined()
    expect(attr(openTag(native, 'base'), 'data-readonly')).toBeUndefined()
  })

  it('无效时错误文案顶替说明, 经 aria-describedby 关联; isRequired 落原生 required', () => {
    const html = render({
      label: 'L',
      value: '',
      description: '说明',
      isInvalid: true,
      errorMessage: '必填',
      isRequired: true
    })
    const input = openTag(html, 'input')

    expect(html).not.toContain('data-slot="description"')
    expect(attr(input, 'aria-describedby')).toContain(
      attr(openTag(html, 'error-message'), 'id')
    )
    expect(attr(input, 'aria-invalid')).toBe('true')
    expect(input).toMatch(/\srequired=""/)
    expect(attr(openTag(html, 'base'), 'data-required')).toBe('true')
  })

  it('可清除时有不进 Tab 序的清除钮; 只写 onClear 也算可清除', () => {
    const clear = openTag(
      render({ isClearable: true, value: 'q' }),
      'clear-button'
    )
    expect(attr(clear, 'type')).toBe('button')
    expect(attr(clear, 'tabindex')).toBe('-1')
    expect(attr(clear, 'aria-label')).toBe('清空输入')

    expect(render({ onClear: () => {}, value: 'q' })).toContain(
      'data-slot="clear-button"'
    )
    expect(render({ value: 'q' })).not.toContain('data-slot="clear-button"')
  })
})

// 只编译、不执行: 没实现的 v2 属性与取值过不了 tsc (不收下再忽略)
export const inputRejectsUnsupportedProps = () => [
  Input({
    label: 'L',
    // @ts-expect-error 标签一律在框外上方, 不收 labelPlacement
    labelPlacement: 'outside'
  }),
  // @ts-expect-error 没用到的颜色
  Input({ color: 'primary' }),
  // @ts-expect-error 没用到的圆角
  Input({ radius: 'full' }),
  // @ts-expect-error 只收用到的尺寸 sm
  Input({ size: 'lg' }),
  // @ts-expect-error 只收用到的 bordered / underlined
  Input({ variant: 'flat' }),
  // @ts-expect-error 只有 inputWrapper 的槽位覆盖
  Input({ classNames: { label: 'x' } }),
  // @ts-expect-error 没用到的 type
  Input({ type: 'url' }),
  // @ts-expect-error 'name' 不是合法的 type (注册页已改成 text)
  Input({ type: 'name' }),
  // @ts-expect-error onValueChange 拿到的是字符串
  Input({ onValueChange: (value: number) => value }),
  Textarea({
    label: 'L',
    // @ts-expect-error Textarea 同样不收 labelPlacement
    labelPlacement: 'outside'
  }),
  // @ts-expect-error Textarea 的调用点没有可清除的
  Textarea({ isClearable: true }),
  // @ts-expect-error Textarea 的调用点没有 description
  Textarea({ description: '说明' }),
  // @ts-expect-error Textarea 的调用点没有 startContent
  Textarea({ startContent: null })
]
