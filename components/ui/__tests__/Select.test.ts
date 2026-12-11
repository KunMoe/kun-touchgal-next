import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useSelect } from 'react-aria'
import { useSelectState } from 'react-stately'
import { describe, expect, it, vi } from 'vitest'
import {
  KunMultiSelect,
  KunSelect,
  kunSelectDisabledKeys,
  kunSelectItems,
  kunSelectTogglesOnPressStart
} from '../Select'
import { cn } from '~/utils/cn'
import { v2Slots } from '../v2/engine'
import { v2Input } from '../v2/input.gen'
import { v2Select } from '../v2/select.gen'
import type { ReactElement } from 'react'
import type { Key } from 'react-stately'
import type { KunMultiSelectProps, KunSelectProps } from '../Select'
import type { KunSelectOption } from '../selectValue'

// 这里没有 DOM。KunSelect / KunMultiSelect 本身不带 hook: 直接调用拿到它交给内部字段组件的元素,
// 手工喂 react-stately 报上来的键 (onKeys), 守取值的接线 (规则细节在 selectValue.test.ts)。
// 外观与读屏属性看服务端标记: 期望的类名从同一张冻结表算出来, 不抄类名 (Tailwind 会扫测试文件)。
// 打开以后的行为 (焦点、方向键、Esc、浮层) 在浮层批的录制与浏览器里核对
type FieldElement = ReactElement<{
  selectionMode: 'single' | 'multiple'
  selectedKeys: string[]
  onKeys: (keys: readonly Key[]) => void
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
  }) as FieldElement
  return { element, onValueChange }
}

const render = (props: KunSelectProps<number>) =>
  renderToStaticMarkup(createElement(KunSelect<number>, props))

const openTagAt = (html: string, attribute: string) => {
  const at = html.indexOf(attribute)
  return at < 0
    ? null
    : html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1)
}
const slotTag = (html: string, slot: string) =>
  openTagAt(html, ` data-slot="${slot}"`) ?? ''
const attr = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]

// 与 Select.tsx 交给表的取值相同 (没写的外观属性取表的缺省)
const selectSlots = (size?: 'sm') =>
  v2Slots(v2Select, {
    size,
    radius: undefined,
    isDisabled: false,
    isRequired: undefined,
    isInvalid: false,
    labelPlacement: 'outside',
    disableAnimation: false
  })

describe('KunSelect', () => {
  it('固定单选, 当前值换成键', () => {
    const { element } = single()

    expect(element.props.selectionMode).toBe('single')
    expect(element.props.selectedKeys).toEqual(['2'])
  })

  it('value 为 null 时什么都不选', () => {
    expect(single({ value: null }).element.props.selectedKeys).toEqual([])
  })

  it('选中另一项: 回调拿到表里的数字, 不是键的字符串', () => {
    const { element, onValueChange } = single()

    element.props.onKeys(['0'])

    expect(onValueChange).toHaveBeenCalledTimes(1)
    expect(onValueChange).toHaveBeenCalledWith(0)
  })

  it('空 (再点已选项)、同一项、禁用项、表外的键都不回调', () => {
    const { element, onValueChange } = single()

    element.props.onKeys([])
    element.props.onKeys(['2'])
    element.props.onKeys(['1'])
    element.props.onKeys([''])

    expect(onValueChange).not.toHaveBeenCalled()
  })

  it('选项表推出集合的键与禁用键', () => {
    expect(kunSelectItems(status).map((item) => item.key)).toEqual([
      '0',
      '1',
      '2'
    ])
    expect(kunSelectDisabledKeys(status)).toEqual(['1'])
    expect(
      kunSelectDisabledKeys(status.filter((option) => !option.isDisabled))
    ).toEqual([])
  })

  it('项的 textValue 缺省取 label; 有 description 的项渲染成两行', () => {
    const [first, second] = kunSelectItems([
      { value: 0, label: '对象存储', description: '上传到本站' },
      { value: 2, label: '自定义链接', textValue: '外链', className: 'x' }
    ])

    expect(first.props.textValue).toBe('对象存储')
    expect(renderToStaticMarkup(first.props.children as ReactElement)).toBe(
      '<div class="flex flex-col"><span class="text">对象存储</span><span class="text-sm text-default-500">上传到本站</span></div>'
    )
    expect(second.props.textValue).toBe('外链')
    expect(second.props.className).toBe('x')
    expect(second.props.children).toBe('自定义链接')
  })

  // 隐藏的原生 select 列出每一项 (选项表确实被认成了集合), 触发器上显示当前项的文字
  it('SSR 输出里有每一项与当前值', () => {
    const html = render({
      'aria-label': '状态',
      options: status,
      value: 2,
      onValueChange: () => {}
    })

    expect(html).toContain('<option value="0">正常</option>')
    expect(html).toContain('<option value="1">禁言</option>')
    expect(html).toMatch(/<option value="2" selected="">封禁<\/option>/)
    expect(html).toMatch(/data-slot="value"[^>]*>封禁</)
  })

  it('没有当前值时触发器显示 placeholder', () => {
    const html = render({
      'aria-label': '状态',
      placeholder: '请选择',
      options: status,
      value: null,
      onValueChange: () => {}
    })

    expect(html).toMatch(/data-slot="value"[^>]*>请选择</)
    expect(attr(slotTag(html, 'base'), 'data-has-value')).toBeUndefined()
  })

  // 触发器的无障碍名由它的 aria-labelledby 给出: 当前值在前、标签在后, 没有可见标签时指回
  // 触发器自己 (取它的 aria-label)。id 之间用空格分隔, 每一个都指向标记里真有的元素
  // (@heroui/use-aria-multiselect@2.4.16 用逗号拼, 浏览器整个忽略, 旧版靠补丁修)
  it.each([
    ['有标签', { label: '状态' }, ['value', 'label']],
    ['只有 aria-label', { 'aria-label': '状态' }, ['value', 'trigger']]
  ] as const)(
    '触发器的 aria-labelledby 指向真有的元素: %s',
    (_name, chrome, slots) => {
      const html = render({
        ...chrome,
        options: status,
        value: 2,
        onValueChange: () => {}
      })

      expect(labelledBySlots(html)).toEqual(slots)
    }
  )

  it('外观属性落到表与元素上: size 取表、className 加在 base、aria-label 在触发器上', () => {
    const html = render({
      'aria-label': '状态',
      size: 'sm',
      className: 'w-20',
      options: status,
      value: 2,
      onValueChange: () => {}
    })
    const sm = selectSlots('sm')
    // 两种尺寸的类确实不同, 下面的相等才有意义
    expect(sm.trigger).not.toBe(selectSlots().trigger)

    expect(attr(slotTag(html, 'trigger'), 'class')).toBe(sm.trigger)
    expect(attr(slotTag(html, 'base'), 'class')).toBe(cn(sm.base, 'w-20'))
    expect(attr(slotTag(html, 'trigger'), 'aria-label')).toBe('状态')
  })

  // 所有者裁定: 标签画在框外上方, 取 input 表 outside-top 的标签类 (与 Input 相同); 框本身取 select 表
  // 的 outside 落点。base 上不写 data-has-label: 表里 outside 落点的 base 会因它多出给浮动标签留的上边距
  it('标签在框外上方: 排在 mainWrapper 之前, 取 input 表 outside-top 的标签类, 调用点的类追加在后', () => {
    const html = render({
      label: '状态',
      classNames: { label: 'sr-only' },
      options: status,
      value: 2,
      onValueChange: () => {}
    })
    const inputLabel = v2Slots(v2Input, {
      variant: undefined,
      size: undefined,
      fullWidth: undefined,
      isDisabled: false,
      isRequired: undefined,
      isInvalid: false,
      isClearable: false,
      isMultiline: false,
      labelPlacement: 'outside-top',
      disableAnimation: false
    }).label
    expect(inputLabel).not.toBe(selectSlots().label)

    const label = slotTag(html, 'label')
    expect(label.startsWith('<label ')).toBe(true)
    expect(attr(label, 'class')).toBe(cn(inputLabel, 'sr-only'))
    expect(html.indexOf(label)).toBeLessThan(
      html.indexOf(slotTag(html, 'mainWrapper'))
    )
    expect(attr(slotTag(html, 'base'), 'data-has-label')).toBeUndefined()
  })

  // 类型拦不住的调用 (as、any、旧代码的展开) 还有运行时这一道: 名单之外的属性不影响标记
  it('名单之外的属性到不了标记', () => {
    const clean = {
      'aria-label': '状态',
      options: status,
      value: 2,
      onValueChange: () => {}
    }
    const leaked = {
      ...registered,
      disallowEmptySelection: true,
      selectionMode: 'multiple',
      selectedKeys: ['0'],
      isClearable: true
    }

    expect(render({ ...clean, ...(leaked as object) })).toBe(render(clean))
  })
})

// 触发器的 aria-labelledby 里每个 id 所在元素的 data-slot; 标记里没有这个 id 的记成 null
const labelledBySlots = (html: string) => {
  const ids =
    attr(slotTag(html, 'trigger'), 'aria-labelledby')?.split(' ') ?? []
  return ids.map(
    (id) => attr(openTagAt(html, ` id="${id}"`) ?? '', 'data-slot') ?? null
  )
}

// react-hook-form 的 register() 给出 onChange / onBlur / name / ref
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
  }),
  KunSelect({
    options: status,
    value: 2,
    onValueChange: () => {},
    // @ts-expect-error 标签一律在框外上方, 不收 labelPlacement
    labelPlacement: 'outside-left'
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
  }) as FieldElement
  return { element, onValuesChange }
}

describe('KunMultiSelect', () => {
  it('固定多选; 默认允许清空', () => {
    const { element, onValuesChange } = multi()

    expect(element.props.selectionMode).toBe('multiple')
    expect(element.props.selectedKeys).toEqual(['2026'])

    element.props.onKeys([])
    expect(onValuesChange).toHaveBeenCalledWith([])
  })

  it('allowEmpty=false: 空的结果不回调', () => {
    const { element, onValuesChange } = multi({ allowEmpty: false })

    element.props.onKeys([])
    expect(onValuesChange).not.toHaveBeenCalled()
  })

  it('报上来的键里有禁用项时不带上', () => {
    const { element, onValuesChange } = multi()

    element.props.onKeys(['all', 'future', '2026'])

    expect(onValuesChange).toHaveBeenCalledWith(['2026', 'all'])
  })

  it('SSR: 隐藏的原生 select 是多选, 触发器显示全部选中项', () => {
    const html = renderToStaticMarkup(
      createElement(KunMultiSelect<string>, {
        label: '发售年份',
        options: years,
        values: ['all', '2026'],
        onValuesChange: () => {}
      })
    )

    expect(html).toMatch(/<select [^>]*multiple=""/)
    expect(html).toMatch(/data-slot="value"[^>]*>全部年份, 2026</)
  })
})

// 鼠标打开后再按一下触发器由这里关上、并先把焦点交给触发器 (react-aria 的 useMenuTrigger 对鼠标只开
// 不关)。这里守哪些输入方式走这条路; 焦点实际去哪儿在浏览器里核对
describe('按下触发器时开关', () => {
  it.each([
    ['mouse', true],
    ['pen', true],
    ['virtual', true],
    ['touch', false],
    ['keyboard', false]
  ] as const)('%s', (pointerType, toggles) => {
    expect(kunSelectTogglesOnPressStart(pointerType)).toBe(toggles)
  })
})

// 列表里的 Esc 只关列表、不清空选择: react-aria 3.54 的 useSelect 交给列表的参数里自带
// disallowEmptySelection (旧版要自己传 escapeKeyBehavior: 'none')。升级 react-aria 后这条红了,
// 先在浏览器里确认 Esc 还清不清空, 再决定补回哪个参数
describe('列表里的 Esc 不清空选择 (react-aria 的契约)', () => {
  it.each(['single', 'multiple'] as const)('%s', (selectionMode) => {
    let disallowEmptySelection: boolean | undefined
    const Probe = () => {
      const state = useSelectState({
        selectionMode,
        children: kunSelectItems(years)
      })
      const { menuProps } = useSelect({ 'aria-label': '年份' }, state, {
        current: null
      })
      disallowEmptySelection = menuProps.disallowEmptySelection
      return null
    }

    renderToStaticMarkup(createElement(Probe))

    expect(disallowEmptySelection).toBe(true)
  })
})
