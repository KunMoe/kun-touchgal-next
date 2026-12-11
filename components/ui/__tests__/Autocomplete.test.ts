import { createElement } from 'react'
import { I18nProvider } from 'react-aria'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Autocomplete, AutocompleteItem } from '../Autocomplete'
import { kunButtonRacClass } from '../buttonClass'
import { v2Autocomplete } from '../v2/autocomplete.gen'
import { v2Slots } from '../v2/engine'
import { v2Input } from '../v2/input.gen'
import type {
  Attributes,
  FunctionComponent,
  JSX,
  ReactElement,
  ReactNode
} from 'react'

// 这里没有 DOM, 看的是关着时的服务端标记: 结构、读屏属性与两个按钮。期望的类名从同一张冻结表算
// 出来, 不抄类名 (Tailwind 会扫测试文件)。打开、输入、提交、清除与输入法的行为在浮层批的录制
// (ac-user) 与浏览器里核对
interface User {
  id: number
  name: string
}

type AutocompleteProps = Parameters<typeof Autocomplete<User>>[0]

// .ts 里写不了 JSX。子元素照 react/no-children-prop 走 createElement 的第三个参数, 类型照组件自己的
// props 查 (同 Table.test.ts)
const el = <P extends { children?: unknown }>(
  type: (props: P) => ReactElement | null,
  props: Omit<P, 'children'> & Attributes,
  children: P['children']
): JSX.Element =>
  createElement(type as FunctionComponent<P>, props as P, children as ReactNode)

// 站点在 app/providers.tsx 里给 react-aria 包了 zh-CN
const render = ({
  children = (user) =>
    el(AutocompleteItem, { key: user.id, textValue: user.name }, user.name),
  ...props
}: Partial<AutocompleteProps> = {}) =>
  renderToStaticMarkup(
    el(
      I18nProvider,
      { locale: 'zh-CN' },
      el(
        Autocomplete<User>,
        {
          placeholder: '按用户名筛选',
          fullWidth: true,
          isClearable: true,
          items: [{ id: 11, name: 'kun' }],
          inputValue: '',
          onInputChange: () => {},
          onSelectionChange: () => {},
          startContent: createElement('b', null, '搜'),
          ...props
        },
        children
      )
    )
  )

const tagWith = (html: string, attribute: string, from = 0) => {
  const at = html.indexOf(attribute, from)
  return at < 0
    ? ''
    : html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1)
}
const attr = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]
const buttons = (html: string) =>
  [...html.matchAll(/<button [^>]*>/g)].map(([tag]) => tag)

const acSlots = v2Slots(v2Autocomplete, {
  isClearable: true,
  disableAnimation: false
})
// 与 textField.tsx 交给表的取值相同: 没有标签 (outside)、整宽、输入框自己不带清除钮
const inputSlots = v2Slots(v2Input, {
  variant: undefined,
  size: undefined,
  fullWidth: true,
  isDisabled: false,
  isRequired: undefined,
  isInvalid: false,
  isClearable: false,
  isMultiline: false,
  labelPlacement: 'outside',
  disableAnimation: false
})
const iconButton = {
  size: 'sm',
  variant: 'light',
  radius: 'full',
  isIconOnly: true
} as const

describe('Autocomplete 的服务端标记 (关着)', () => {
  it('外层是 autocomplete 表的 base, 里面是一个 Input 的结构; 关着时没有浮层与列表', () => {
    const html = render()

    expect(html.startsWith(`<div class="${acSlots.base}">`)).toBe(true)
    expect(attr(tagWith(html, ' data-slot="input-wrapper"'), 'class')).toBe(
      inputSlots.inputWrapper
    )
    expect(attr(tagWith(html, ' data-slot="input"'), 'class')).toBe(
      inputSlots.input
    )
    expect(html).not.toContain('role="listbox"')
    expect(html).not.toContain('data-open')
  })

  it('输入框是 combobox: 读屏名取 placeholder, 前后都有内容', () => {
    const input = tagWith(render({ inputValue: 'ku' }), ' data-slot="input"')

    expect(attr(input, 'role')).toBe('combobox')
    expect(attr(input, 'aria-label')).toBe('按用户名筛选')
    expect(attr(input, 'aria-autocomplete')).toBe('list')
    expect(attr(input, 'aria-expanded')).toBe('false')
    expect(attr(input, 'value')).toBe('ku')
    expect(attr(input, 'data-has-start-content')).toBe('true')
    expect(attr(input, 'data-has-end-content')).toBe('true')
  })

  it('端部先是清除钮、再是展开钮, 两个都不进 Tab 序', () => {
    const html = render()
    const end = tagWith(html, `class="${acSlots.endContentWrapper}"`)
    const [clear, selector] = buttons(html.slice(html.indexOf(end)))

    expect(attr(clear, 'tabindex')).toBe('-1')
    expect(attr(selector, 'tabindex')).toBe('-1')
    expect(attr(clear, 'class')).toBe(
      kunButtonRacClass({ ...iconButton, className: acSlots.clearButton })
    )
    expect(attr(selector, 'class')).toBe(
      kunButtonRacClass({ ...iconButton, className: acSlots.selectorButton })
    )
  })

  // 清除钮只接按压, 不借展开钮的 id、名字与弹出属性 (v2 两个按钮都读成「显示建议」)
  it('清除钮的读屏名是「清除」, 不带 aria-haspopup / aria-expanded; 有输入时才可见, 看不见时对读屏隐藏', () => {
    const [emptyClear, selector] = buttons(render())
    const [typedClear] = buttons(render({ inputValue: 'k' }))

    expect(attr(emptyClear, 'aria-label')).toBe('清除')
    expect(attr(emptyClear, 'aria-haspopup')).toBeUndefined()
    expect(attr(emptyClear, 'aria-expanded')).toBeUndefined()
    expect(attr(emptyClear, 'data-visible')).toBe('false')
    expect(attr(emptyClear, 'aria-hidden')).toBe('true')
    expect(attr(emptyClear, 'tabindex')).toBe('-1')
    expect(attr(typedClear, 'data-visible')).toBe('true')
    expect(attr(typedClear, 'aria-hidden')).toBeUndefined()
    expect(attr(typedClear, 'tabindex')).toBe('-1')
    expect(attr(selector, 'aria-label')).toBe('显示建议')
    expect(attr(selector, 'aria-haspopup')).toBe('listbox')
    expect(attr(selector, 'aria-expanded')).toBe('false')
    expect(attr(emptyClear, 'id')).not.toBe(attr(selector, 'id'))
  })

  it('isLoading: 展开钮禁用并换成转圈 (v2 Button 的 isLoading)', () => {
    const idle = buttons(render())[1]
    const html = render({ isLoading: true })
    const loading = buttons(html)[1]

    expect(idle).not.toContain(' disabled=""')
    expect(loading).toContain(' disabled=""')
    expect(attr(loading, 'class')).toBe(
      kunButtonRacClass({
        ...iconButton,
        isDisabled: true,
        className: acSlots.selectorButton
      })
    )
    expect(html.slice(html.indexOf(loading))).toMatch(
      /^<button [^>]*><div aria-label="加载中"/
    )
  })
})

// 只编译、不执行: 没有实现的 v2 属性写了过不了 tsc
export const autocompleteRejectsUnimplementedProps = (
  base: AutocompleteProps
) => [
  // @ts-expect-error 没有标签
  Autocomplete({ ...base, label: '用户' }),
  // @ts-expect-error 不收自定义值
  Autocomplete({ ...base, allowsCustomValue: true }),
  // @ts-expect-error 选中值不受控, 由 onSelectionChange 报出
  Autocomplete({ ...base, selectedKey: '1' }),
  // @ts-expect-error 列表由调用点按输入取数, 不收 defaultItems
  Autocomplete({ ...base, defaultItems: [] }),
  // @ts-expect-error 只收裸的 isClearable (缺省也是可清除)
  Autocomplete({ ...base, isClearable: false })
]
