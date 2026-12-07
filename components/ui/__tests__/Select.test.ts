import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { KunMultiSelect, KunSelect } from '../Select'
import type { ReactElement } from 'react'
import type { KunMultiSelectProps, KunSelectProps } from '../Select'
import type { KunSelectOption } from '../selectValue'

// 这里没有 DOM: 组件本身不带 hook, 直接调用拿到它交给 HeroUI Select 的那个元素, 再手工喂
// onSelectionChange。取值规则的细节在 selectValue.test.ts, 这里只守接线
type SelectElement = ReactElement<{
  selectionMode: string
  selectedKeys: string[]
  disabledKeys?: string[]
  disallowEmptySelection?: boolean
  onSelectionChange: (keys: 'all' | Set<string>) => void
  onPointerDown: (e: {
    button: number
    pointerType: string
    currentTarget: { focus: (options?: FocusOptions) => void }
  }) => void
  listboxProps?: { escapeKeyBehavior?: string }
  children: ReactElement<{
    textValue: string
    className?: string
    children: unknown
  }>[]
}>

const status: KunSelectOption<number>[] = [
  { value: 0, label: '正常' },
  { value: 1, label: '禁言', isDisabled: true },
  { value: 2, label: '封禁' }
]

const single = (props: Partial<KunSelectProps<number>> = {}) => {
  const onValueChange = vi.fn()
  const element = KunSelect({
    'aria-label': '状态',
    options: status,
    value: 2,
    onValueChange,
    ...props
  }) as SelectElement
  return { element, onValueChange }
}

describe('KunSelect', () => {
  it('固定单选, 当前值与禁用项由选项表推出', () => {
    const { element } = single()

    expect(element.props.selectionMode).toBe('single')
    expect(element.props.selectedKeys).toEqual(['2'])
    expect(element.props.disabledKeys).toEqual(['1'])
    expect(element.props.children.map((item) => item.key)).toEqual([
      '0',
      '1',
      '2'
    ])
  })

  it('value 为 null 时什么都不选; 没有禁用项时不传 disabledKeys', () => {
    const { element } = single({
      value: null,
      options: status.filter((option) => !option.isDisabled)
    })

    expect(element.props.selectedKeys).toEqual([])
    expect(element.props.disabledKeys).toBeUndefined()
  })

  it('选中另一项: 回调拿到表里的数字, 不是键的字符串', () => {
    const { element, onValueChange } = single()

    element.props.onSelectionChange(new Set(['0']))

    expect(onValueChange).toHaveBeenCalledTimes(1)
    expect(onValueChange).toHaveBeenCalledWith(0)
  })

  it('空集 (再点已选项)、同一项、禁用项、表外的键都不回调', () => {
    const { element, onValueChange } = single()

    element.props.onSelectionChange(new Set())
    element.props.onSelectionChange(new Set(['2']))
    element.props.onSelectionChange(new Set(['1']))
    element.props.onSelectionChange(new Set(['']))
    element.props.onSelectionChange('all')

    expect(onValueChange).not.toHaveBeenCalled()
  })

  it('外观属性原样交给 HeroUI', () => {
    const { element } = single({ size: 'sm', className: 'w-20' })
    const props = element.props as Record<string, unknown>

    expect(props.size).toBe('sm')
    expect(props.className).toBe('w-20')
    expect(props['aria-label']).toBe('状态')
    expect(props.onChange).toBeUndefined()
  })

  // 类型拦不住的调用 (as、any、旧代码的展开) 还有运行时这一道: 名单之外的属性到不了 HeroUI
  it('名单之外的属性不透传', () => {
    const leaked = {
      ...registered,
      disallowEmptySelection: true,
      selectionMode: 'multiple',
      selectedKeys: ['0'],
      isClearable: true
    }
    const element = KunSelect({
      'aria-label': '状态',
      options: status,
      value: 2,
      onValueChange: () => {},
      ...(leaked as object)
    }) as SelectElement
    const props = element.props as Record<string, unknown>

    expect(props.onChange).toBeUndefined()
    expect(props.onBlur).toBeUndefined()
    expect(props.name).toBeUndefined()
    expect(props.ref).toBeUndefined()
    expect(props.isClearable).toBeUndefined()
    expect(props.disallowEmptySelection).toBeUndefined()
    expect(props.selectionMode).toBe('single')
    expect(props.selectedKeys).toEqual(['2'])
    expect(props['aria-label']).toBe('状态')
    // 没传的外观属性不以 undefined 的形式出现: HeroUI 那边「没给」与「给了 undefined」不总是一回事
    expect('size' in props).toBe(false)
    expect('id' in props).toBe(false)
    expect('label' in props).toBe(false)
  })

  it('项的 textValue 缺省取 label; 有 description 的项渲染成两行', () => {
    const { element } = single({
      options: [
        { value: 0, label: '对象存储', description: '上传到本站' },
        { value: 2, label: '自定义链接', textValue: '外链', className: 'x' }
      ]
    })
    const [first, second] = element.props.children

    expect(first.props.textValue).toBe('对象存储')
    expect(renderToStaticMarkup(first.props.children as ReactElement)).toBe(
      '<div class="flex flex-col"><span class="text">对象存储</span><span class="text-small text-default-500">上传到本站</span></div>'
    )
    expect(second.props.textValue).toBe('外链')
    expect(second.props.className).toBe('x')
    expect(second.props.children).toBe('自定义链接')
  })

  // 经真的 HeroUI Select 渲染一遍: 选项表确实被认成了集合 (隐藏的原生 select 列出每一项),
  // 触发器上显示当前项的文字
  it('SSR 输出里有每一项与当前值', () => {
    const html = renderToStaticMarkup(
      createElement(KunSelect<number>, {
        'aria-label': '状态',
        options: status,
        value: 2,
        onValueChange: () => {}
      })
    )

    expect(html).toContain('<option value="0">正常</option>')
    expect(html).toContain('<option value="1">禁言</option>')
    expect(html).toMatch(/<option value="2" selected="">封禁<\/option>/)
    expect(html).toMatch(/data-slot="value"[^>]*>封禁</)
  })

  // 触发器的无障碍名由它的 aria-labelledby 给出: 当前值在前、标签在后, 没有可见标签时指回
  // 触发器自己 (取它的 aria-label)。@heroui/use-aria-multiselect@2.4.16 用逗号拼这个 id 列表,
  // 拼出来的不是任何元素的 id, 浏览器整个忽略: 标签画在触发器外面的 (labelPlacement 为
  // outside / outside-left) 无障碍名只剩当前值, 读成「30」。
  // patches/@heroui__use-aria-multiselect@2.4.16.patch 改成空格分隔 (上游 2.4.21 同)。
  // 升级 HeroUI 时删补丁, 这两条留着
  it.each([
    [
      '标签在触发器外面',
      { label: '状态', labelPlacement: 'outside-left' },
      ['value', 'label']
    ],
    ['只有 aria-label', { 'aria-label': '状态' }, ['value', 'trigger']]
  ] as const)(
    '触发器的 aria-labelledby 指向真有的元素: %s',
    (_name, chrome, slots) => {
      const html = renderToStaticMarkup(
        createElement(KunSelect<number>, {
          ...chrome,
          options: status,
          value: 2,
          onValueChange: () => {}
        })
      )

      expect(labelledBySlots(html)).toEqual(slots)
    }
  )
})

// 触发器的 aria-labelledby 里每个 id 所在元素的 data-slot; 标记里没有这个 id 的记成 null
const labelledBySlots = (html: string) => {
  const openTagWith = (attribute: string) => {
    const at = html.indexOf(attribute)
    return at < 0
      ? null
      : html.slice(html.lastIndexOf('<', at), html.indexOf('>', at))
  }
  const trigger = openTagWith(' data-slot="trigger"') ?? ''
  const ids = /aria-labelledby="([^"]*)"/.exec(trigger)?.[1].split(' ') ?? []
  return ids.map(
    (id) =>
      /data-slot="([^"]*)"/.exec(openTagWith(` id="${id}"`) ?? '')?.[1] ?? null
  )
}

// HeroUI 的 react-hook-form 写法: register 给出 onChange / onBlur / name / ref
const registered = {
  onChange: () => {},
  onBlur: () => {},
  name: 'status',
  ref: () => {}
}

// 只编译、不执行: 取值相关的属性不在外观名单里, 传了过不了 tsc; 展开进来的也一样
export const kunSelectRejectsSelectionProps = () => [
  // @ts-expect-error 展开带进来的 onChange / name / ref
  KunSelect({
    options: status,
    value: 2,
    onValueChange: () => {},
    ...registered
  }),
  // @ts-expect-error 展开带进来的 disallowEmptySelection
  KunMultiSelect({
    options: status,
    values: [2],
    onValuesChange: () => {},
    ...{ disallowEmptySelection: true }
  }),
  KunSelect({
    options: status,
    value: 2,
    onValueChange: () => {},
    // @ts-expect-error selectedKeys 由 value 推出
    selectedKeys: ['0']
  }),
  KunSelect({
    options: status,
    value: 2,
    onValueChange: () => {},
    // @ts-expect-error onChange 给的是逗号拼出来的字符串
    onChange: () => {}
  }),
  KunSelect<number>({
    options: status,
    value: 2,
    // @ts-expect-error 回调的参数是选项表的值类型
    onValueChange: (value: string) => value
  })
]

const years: KunSelectOption<string>[] = [
  { value: 'all', label: '全部年份' },
  { value: 'future', label: '未发售', isDisabled: true },
  { value: '2026', label: '2026' }
]

const multi = (props: Partial<KunMultiSelectProps<string>> = {}) => {
  const onValuesChange = vi.fn()
  const element = KunMultiSelect({
    label: '发售年份',
    options: years,
    values: ['2026'],
    onValuesChange,
    ...props
  }) as SelectElement
  return { element, onValuesChange }
}

describe('KunMultiSelect', () => {
  it('固定多选; 默认允许清空', () => {
    const { element, onValuesChange } = multi()

    expect(element.props.selectionMode).toBe('multiple')
    expect(element.props.selectedKeys).toEqual(['2026'])
    expect(element.props.disabledKeys).toEqual(['future'])
    expect(element.props.disallowEmptySelection).toBe(false)

    element.props.onSelectionChange(new Set())
    expect(onValuesChange).toHaveBeenCalledWith([])
  })

  it('allowEmpty=false: 交给 HeroUI 的 disallowEmptySelection, 空集也不回调', () => {
    const { element, onValuesChange } = multi({ allowEmpty: false })

    expect(element.props.disallowEmptySelection).toBe(true)
    element.props.onSelectionChange(new Set())
    expect(onValuesChange).not.toHaveBeenCalled()
  })

  it('全选 (Ctrl+A 展开后的全部键) 不带上禁用项', () => {
    const { element, onValuesChange } = multi()

    element.props.onSelectionChange(new Set(['all', 'future', '2026']))

    expect(onValuesChange).toHaveBeenCalledWith(['2026', 'all'])
  })
})

// 鼠标打开后焦点回不到触发器 (弹窗里回到弹窗本身) 的修补只是一个 pointerdown: 这里守它接在两个组件上、
// 只管鼠标与触控笔的主键; 焦点实际去哪儿要在浏览器里冒烟
describe('按下触发器先聚焦它', () => {
  const press = (
    element: SelectElement,
    event: { button: number; pointerType: string }
  ) => {
    const focus = vi.fn()
    element.props.onPointerDown({ ...event, currentTarget: { focus } })
    return focus
  }

  it.each([
    ['KunSelect', () => single().element],
    ['KunMultiSelect', () => multi().element]
  ])('%s', (_name, element) => {
    const mouse = press(element(), { button: 0, pointerType: 'mouse' })
    const pen = press(element(), { button: 0, pointerType: 'pen' })
    const touch = press(element(), { button: 0, pointerType: 'touch' })
    const secondary = press(element(), { button: 2, pointerType: 'mouse' })

    expect(mouse).toHaveBeenCalledWith({ preventScroll: true })
    expect(pen).toHaveBeenCalledTimes(1)
    expect(touch).not.toHaveBeenCalled()
    expect(secondary).not.toHaveBeenCalled()
  })
})

// react-aria 默认在有选中项时把列表里的 Esc 当「清空选择」: 多选按一下 Esc 全部清空、列表还开着。
// 这里守的是两个组件都把 escapeKeyBehavior: 'none' 交给 HeroUI (允许清空与不许清空的多选一样);
// 它经 Listbox 透传到 useSelectableCollection 之后 Esc 只关列表, 那一段要在浏览器里冒烟
describe('列表里的 Esc 不清空选择', () => {
  it.each([
    ['KunSelect', () => single().element],
    ['KunMultiSelect', () => multi().element],
    [
      'KunMultiSelect allowEmpty=false',
      () => multi({ allowEmpty: false }).element
    ]
  ])('%s', (_name, element) => {
    expect(element().props.listboxProps).toEqual({ escapeKeyBehavior: 'none' })
  })
})
