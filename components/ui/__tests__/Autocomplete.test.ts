import { readFileSync } from 'fs'
import { join } from 'path'
import { createElement } from 'react'
import { I18nProvider } from 'react-aria'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Autocomplete, AutocompleteItem } from '../Autocomplete'
import { kunAutocompleteKeyRoute } from '../autocompleteKey'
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
// (ac-user) 与浏览器里核对; 按键的分派是纯函数, 在这里测; 动作模式靠着的 react-stately / react-aria
// 内部行为读两个包的产物源码钉住 (文件末尾)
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
      /^<button [^>]*><div aria-hidden="true"/
    )
  })
})

describe('Autocomplete 的动作模式 (onAction) 的服务端标记 (关着)', () => {
  const renderAction = (inputValue = '') =>
    render({ onSelectionChange: undefined, onAction: () => {}, inputValue })

  it('与取值模式同一套结构与读屏属性; 关着时没有浮层与列表', () => {
    const html = renderAction('ku')
    const input = tagWith(html, ' data-slot="input"')

    expect(html.startsWith(`<div class="${acSlots.base}">`)).toBe(true)
    expect(attr(input, 'role')).toBe('combobox')
    expect(attr(input, 'aria-label')).toBe('按用户名筛选')
    expect(attr(input, 'aria-expanded')).toBe('false')
    expect(attr(input, 'value')).toBe('ku')
    expect(html).not.toContain('role="listbox"')
    expect(html).not.toContain('data-open')
  })

  it('清除钮照旧: 有输入时才可见, 两个按钮都不进 Tab 序', () => {
    const [emptyClear] = buttons(renderAction())
    const [typedClear, selector] = buttons(renderAction('k'))

    expect(attr(emptyClear, 'aria-hidden')).toBe('true')
    expect(attr(typedClear, 'data-visible')).toBe('true')
    expect(attr(typedClear, 'tabindex')).toBe('-1')
    expect(attr(selector, 'tabindex')).toBe('-1')
  })
})

describe('kunAutocompleteKeyRoute: 输入框上的按键交给谁', () => {
  const key = (name: string, { isComposing = false, keyCode = 0 } = {}) => ({
    key: name,
    keyCode,
    nativeEvent: { isComposing }
  })
  const valueOpen = { isAction: false, isOpen: true, hasFocusedItem: true }
  const actionOpen = { isAction: true, isOpen: true, hasFocusedItem: true }

  it('输入法选字时的回车与 Esc 归输入法 (两种模式都是); Safari 只剩 keyCode 229 可辨', () => {
    for (const view of [valueOpen, actionOpen]) {
      expect(
        kunAutocompleteKeyRoute(key('Enter', { isComposing: true }), view)
      ).toBe('native')
      expect(
        kunAutocompleteKeyRoute(key('Enter', { keyCode: 229 }), view)
      ).toBe('native')
      expect(
        kunAutocompleteKeyRoute(key('Escape', { keyCode: 229 }), view)
      ).toBe('native')
    }
    // 安卓虚拟键盘的普通按键 keyCode 也是 229: 不是回车 / Esc 的照常交给组合框
    expect(
      kunAutocompleteKeyRoute(key('Unidentified', { keyCode: 229 }), valueOpen)
    ).toBe('combobox')
  })

  it('取值模式: Tab 与回车照 v2 交给组合框 (列表开着时提交虚拟焦点所在的项)', () => {
    expect(kunAutocompleteKeyRoute(key('Tab'), valueOpen)).toBe('combobox')
    expect(kunAutocompleteKeyRoute(key('Enter'), valueOpen)).toBe('combobox')
    expect(
      kunAutocompleteKeyRoute(key('Enter'), {
        ...valueOpen,
        hasFocusedItem: false
      })
    ).toBe('combobox')
  })

  it('动作模式: Tab 只移走焦点, 不论列表开没开、有没有虚拟焦点项', () => {
    for (const isOpen of [true, false]) {
      for (const hasFocusedItem of [true, false]) {
        expect(
          kunAutocompleteKeyRoute(key('Tab'), {
            isAction: true,
            isOpen,
            hasFocusedItem
          })
        ).toBe('native')
      }
    }
  })

  it('动作模式: 列表开着而没有虚拟焦点项时回车被拦下; 有虚拟焦点项、或列表关着时交给组合框', () => {
    expect(
      kunAutocompleteKeyRoute(key('Enter'), {
        ...actionOpen,
        hasFocusedItem: false
      })
    ).toBe('swallow')
    expect(kunAutocompleteKeyRoute(key('Enter'), actionOpen)).toBe('combobox')
    expect(
      kunAutocompleteKeyRoute(key('Enter'), {
        isAction: true,
        isOpen: false,
        hasFocusedItem: false
      })
    ).toBe('combobox')
  })

  it('方向键与 Esc 两种模式都交给组合框', () => {
    for (const view of [valueOpen, actionOpen]) {
      for (const name of ['ArrowDown', 'ArrowUp', 'Escape']) {
        expect(kunAutocompleteKeyRoute(key(name), view)).toBe('combobox')
      }
    }
  })
})

// 动作模式 (../Autocomplete.tsx 文件头的「动作」一段) 靠着 react-stately 与 react-aria 的几处内部行为
// 才成立, 它们变了不会报错, 只会让屏蔽标签的列表开不出来、按 Tab 就屏蔽、或同一个标签选不了第二次。
// 做法同 overlay/__tests__/racContract.test.ts: 读产物源码钉住, 两个包钉的是精确版本, 只有升级时这里
// 才会变红 —— 那时逐条对照新版本的源码, 行为仍成立就改正则与版本号, 不成立就先改 Autocomplete.tsx
// (并在浏览器里重跑设置页「内容控制」的屏蔽标签冒烟)
describe('自动完成的动作模式依赖的 react-stately 3.52 / react-aria 3.54 内部行为', () => {
  const PINNED = { 'react-stately': '3.52.0', 'react-aria': '3.54.0' }
  const root = process.cwd()
  const read = (file: string) =>
    readFileSync(join(root, 'node_modules', file), 'utf8')
  const stateSource = read(
    'react-stately/dist/private/combobox/useComboBoxState.mjs'
  )
  const ariaSource = read('react-aria/dist/private/combobox/useComboBox.mjs')

  it('package.json 钉的与装着的都是核对过的精确版本', () => {
    const manifest = JSON.parse(
      readFileSync(join(root, 'package.json'), 'utf8')
    ) as { dependencies: Record<string, string> }
    for (const [name, version] of Object.entries(PINNED)) {
      expect(manifest.dependencies[name]).toBe(version)
      const installed = JSON.parse(
        readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')
      ) as { version: string }
      expect(installed.version).toBe(version)
    }
  })

  it('选中值受控为空: 每选一次都报 onSelectionChange, 不拿项名改写受控的输入, 也不因选中而关列表', () => {
    // 依赖它: onAction 每次都报 (同一项解除屏蔽后能再选)
    expect(stateSource).toContain(
      'if (key !== displayValue) props.onSelectionChange?.(key);'
    )
    // 依赖它: 选中之后框里还是用户打的字, 清不清空由调用点决定
    expect(stateSource).toContain(
      'if (displayValue !== lastValueRef.current && (props.inputValue === undefined || value === undefined)) resetInputValue();'
    )
    // 依赖它: 选中之后列表留着 (在途时项都禁用), 调用点清空输入、列表变空才关
    expect(stateSource).toContain(
      "if (displayValue != null && displayValue !== lastValueRef.current && selectionMode === 'single') closeMenu();"
    )
  })

  it('受控 items 为空也照样打开, 不允许空列表时随后的 effect 才关上 (所以要拦住空浮层)', () => {
    expect(stateSource).toContain(
      'if (allowsEmptyCollection || filteredCollection.size > 0 || displayAllItems && originalCollection.size > 0 || props.items) {'
    )
    expect(stateSource).toMatch(
      /if \(!showAllItems && !allowsEmptyCollection && triggerState\.isOpen && filteredCollection\.size === 0\) \{\s*closedDueToEmpty\.current = true;\s*closeMenu\(\);/
    )
  })

  it('打字时列表空着就不开, 之后只重开「因为空才关上」的: 从没开过的要组件自己补开', () => {
    expect(stateSource).toContain(
      "if (isFocused && (filteredCollection.size > 0 || allowsEmptyCollection) && !triggerState.isOpen && inputValue !== lastValue && menuTrigger !== 'manual')"
    )
    expect(stateSource).toContain(
      "if (isFocused && closedDueToEmpty.current && filteredCollection.size > 0 && !triggerState.isOpen && menuTrigger !== 'manual') {"
    )
    // 依赖它: 列表关着时 state.collection 是冻结的那份, 有没有新到的结果要看调用点交来的 items
    expect(stateSource).toMatch(
      /if \(showAllItems\) return originalCollection;\s*else return filteredCollection;\s*\} else return lastCollection;/
    )
  })

  it('Tab 与回车都经 commit: 列表开着、有虚拟焦点项时选中它, 否则提交输入并关列表', () => {
    expect(ariaSource).toMatch(
      /Tab: \(\)=>\{[\s\S]*?if \(state\.isOpen\) state\.commit\(\);\s*return \{\s*shouldPreventDefault: false,\s*shouldContinuePropagation: true/
    )
    expect(ariaSource).toMatch(
      /Enter: \(e\)=>\{[\s\S]*?state\.commit\(\);\s*return \{\s*shouldPreventDefault: shouldPreventDefault\s*\};\s*\},\s*Tab:/
    )
    expect(stateSource).toMatch(
      /if \(triggerState\.isOpen && selectionManager\.focusedKey != null\) \{[\s\S]*?else selectionManager\.select\(selectionManager\.focusedKey\);\s*\} else commitValue\(\);/
    )
    // 依赖它: 没有虚拟焦点项时的回车会把列表关上、作废「因为空才关上」的重开 (所以动作模式拦下它)
    expect(stateSource).toMatch(
      /const commitValue = \(\)=>\{\s*closedDueToEmpty\.current = false;\s*if \(allowsCustomValue\) \{[\s\S]*?inputValue === itemText \? commitSelection\(\) : commitCustomValue\(\);/
    )
  })

  it('打字才打开: 获得焦点只在 menuTrigger 为 focus 时打开; 列表开着时条数变了由 useComboBox 播报', () => {
    expect(stateSource).toContain(
      "if (menuTrigger === 'focus' && !props.isReadOnly) open(null, 'focus');"
    )
    // 依赖它: BlockedTags.tsx 的状态区不报条数
    expect(ariaSource).toContain(
      'if (state.isOpen && (didOpenWithoutFocusedItem || optionCount !== lastSize.current)) {'
    )
  })
})

// 只编译、不执行: 没有实现的 v2 属性写了过不了 tsc
export const autocompleteRejectsUnimplementedProps = (
  base: AutocompleteProps
) => [
  // @ts-expect-error 没有标签
  Autocomplete({ ...base, label: '用户' }),
  // @ts-expect-error 不收自定义值 (动作模式由组件自己打开)
  Autocomplete({ ...base, allowsCustomValue: true }),
  // @ts-expect-error 不收选中值: 取值模式由 onSelectionChange 报出, 动作模式恒为空
  Autocomplete({ ...base, selectedKey: '1' }),
  // @ts-expect-error 列表由调用点按输入取数, 不收 defaultItems
  Autocomplete({ ...base, defaultItems: [] }),
  // @ts-expect-error 只收裸的 isClearable (缺省也是可清除)
  Autocomplete({ ...base, isClearable: false })
]

// 只编译、不执行: 取值 (onSelectionChange) 与动作 (onAction) 二选一
export const autocompleteTakesOneMode = (
  common: Omit<AutocompleteProps, 'onSelectionChange' | 'onAction'>
) => [
  Autocomplete({ ...common, onSelectionChange: () => {} }),
  Autocomplete({ ...common, onAction: () => {} }),
  // @ts-expect-error 两个都写
  Autocomplete({ ...common, onSelectionChange: () => {}, onAction: () => {} }),
  // @ts-expect-error 两个都不写
  Autocomplete({ ...common })
]
