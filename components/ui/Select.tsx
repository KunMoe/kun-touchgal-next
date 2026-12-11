'use client'

import { useMemo, useRef } from 'react'
import {
  HiddenSelect,
  mergeProps,
  useButton,
  useFocusRing,
  useHover,
  useSelect
} from 'react-aria'
import { useSelectState } from 'react-stately'
import { cn } from '~/utils/cn'
import { ChevronDownIcon } from './icons'
import { KunListItem, KunListView } from './listView'
import { KunPositionedOverlay } from './overlay/PositionedOverlay'
import {
  kunScrollShadowClass,
  kunScrollShadowStyle,
  useKunScrollOverflow
} from './ScrollShadow'
import {
  kunResolveMultiSelection,
  kunResolveSingleSelection,
  kunSelectKey
} from './selectValue'
import { v2Slots } from './v2/engine'
import { v2Input } from './v2/input.gen'
import { v2Popover } from './v2/popover.gen'
import { v2Select } from './v2/select.gen'
import type { CSSProperties, ReactNode } from 'react'
import type { PressEvent } from 'react-aria'
import type { Key } from 'react-stately'
import type { KunSelectOption } from './selectValue'

export type { KunSelectOption } from './selectValue'

// 下拉只经这两个组件用 (kun/inv-heroui-01): 选项是一张表, 取值按表回查 (规则与理由在
// selectValue.ts)。行为取 react-aria 的 useSelectState / useSelect / HiddenSelect (与 v2 的
// use-aria-multiselect 同源, 版本更新), 外观取冻结的 v2 select 表, 列表在 listView.tsx。DOM 与
// data-* 照抄 v2 的 use-select.ts / select.tsx。
//
// 所有者裁定: 标签一律画在框外上方, 与 Input 相同 (textField.tsx)。v2 的 select 表没有 outside-top,
// 框本身取 outside 落点 (v2 没有标签时就是它, 高度、内边距与今天无标签的框相同), 标签取 input 表
// outside-top 的标签类 (同一张表单里两种框的标签一样)。所以不收 labelPlacement。
//
// 照 v2 的几处 (react-aria 的缺省不同):
// - 鼠标 / 触控笔按下触发器时开关列表 (react-aria 只开不关; 触发器不算浮层的外部, 开着时再按一下由
//   这里关上), 按下时先把焦点交给触发器: 关上后焦点回到它 (v2 丢了这一步, 弹窗里回到弹窗本身, 由
//   旧版的 pointerdown 补上)
// - 只在打开期间锁页面滚动 (v2 的 use-select 自己调 usePreventScroll; 这里交给浮层的 shouldBlockScroll)
// - 浮层在触发器下方 5px、与触发器同宽 (v2 打开时把触发器的宽度写在定位的元素上), 焦点不关在浮层里:
//   Tab 出去即关
// - 列表外层是带遮罩的滚动层 (v2 的 ScrollShadow: 上下各留 15px 余量、隐藏滚动条), 最高 256px
//
// 与 v2 不同处 (跟随 react-aria 3.54):
// - 关着的多选触发器上打字不再选中 (v2 会用匹配的那一项替换整个选择); 单选照旧
// - 多选列表里 Ctrl+A 不再全选 (useSelectState 丢掉「全选」); 单选本来没有
// - 列表里按 Esc 只关列表、不清空选择: react-aria 给列表的参数里已带 disallowEmptySelection, 不再
//   需要旧版的 escapeKeyBehavior: 'none'
// - 选项表为空时打不开 (v2 打开一个写着 No items. 的空列表)
// - 隐藏的原生 select 是 3.54 的: 固定定位在左上角、第一项是 nbsp 的空选项
// - 浮层的对话框有名字, 与列表框取同一组 aria-labelledby (标签, 没有标签时是带 aria-label 的触发器);
//   v2 的对话框没有名字。不指向触发器本身: 它在引用链里只算文字内容, 名字会是当前选中的值

// 外观属性: 只收调用点用到的 (取值也只收用到的)
interface KunSelectChromeProps {
  label?: string
  'aria-label'?: string
  placeholder?: string
  size?: 'sm'
  radius?: 'lg'
  className?: string
  // 调用点只用来把标签藏成 sr-only
  classNames?: { label?: string }
  startContent?: ReactNode
  isInvalid?: boolean
  errorMessage?: string
  isRequired?: boolean
  isDisabled?: boolean
  id?: string
}

// 取值相关的属性在类型上写成 never: 展开一个带着它们的对象时 tsc 也报 (JSX 的展开不做多余属性检查,
// <KunSelect {...register('x')} /> 本来过得了 tsc)。运行时只读下面解构出来的属性, 别的一概不碰
type KunSelectChrome = KunSelectChromeProps & {
  [
    K in
      | 'selectedKeys'
      | 'defaultSelectedKeys'
      | 'onSelectionChange'
      | 'onChange'
      | 'selectionMode'
      | 'disallowEmptySelection'
      | 'disabledKeys'
      | 'name'
      | 'ref'
      | 'children'
  ]?: never
}

export type KunSelectProps<V extends string | number> = KunSelectChrome & {
  options: readonly KunSelectOption<V>[]
  // null: 还没有选 (显示 placeholder)
  value: V | null
  // 只在选中了表里另一个未禁用的项时调用, 拿到的是那一项的 value
  onValueChange: (value: V) => void
}

export type KunMultiSelectProps<V extends string | number> = KunSelectChrome & {
  options: readonly KunSelectOption<V>[]
  values: readonly V[]
  // 只在结果与 values 不同时调用
  onValuesChange: (values: V[]) => void
  // false: 至少留一项, 取消最后一项不生效
  allowEmpty?: boolean
}

// 两个组件共用的部分: 当前选中的键, 与 react-stately 报上来的新键 (单选是一个或空)
type KunSelectFieldProps<V extends string | number> = KunSelectChromeProps & {
  options: readonly KunSelectOption<V>[]
  selectionMode: 'single' | 'multiple'
  selectedKeys: readonly string[]
  onKeys: (keys: readonly Key[]) => void
}

const dataAttr = (condition: boolean) => (condition ? 'true' : undefined)

const POPOVER = v2Slots(v2Popover, {})

// v2 select 的列表外层: 最高 256px (maxListboxHeight)
const LISTBOX_WRAPPER_STYLE = {
  ...kunScrollShadowStyle,
  maxHeight: 256
} as CSSProperties

// 选项表到 react-stately 集合: 每项一个列表项 (键是 kunSelectKey), 与禁用项的键
export const kunSelectItems = <V extends string | number>(
  options: readonly KunSelectOption<V>[]
) =>
  options.map((option) => (
    <KunListItem
      key={kunSelectKey(option.value)}
      textValue={option.textValue ?? option.label}
      className={option.className}
    >
      {option.description ? (
        <div className="flex flex-col">
          <span className="text">{option.label}</span>
          <span className="text-sm text-default-500">{option.description}</span>
        </div>
      ) : (
        option.label
      )}
    </KunListItem>
  ))

export const kunSelectDisabledKeys = <V extends string | number>(
  options: readonly KunSelectOption<V>[]
) =>
  options
    .filter((option) => option.isDisabled)
    .map((option) => kunSelectKey(option.value))

// 按下触发器时由这里开关的输入方式: 鼠标、触控笔与读屏的虚拟点击 (见文件头)。键盘与触屏不在其中,
// 照 react-aria 的开法 (Enter / 空格 / 方向键, 触屏抬起时)
export const kunSelectTogglesOnPressStart = (
  pointerType: PressEvent['pointerType']
) => pointerType !== 'touch' && pointerType !== 'keyboard'

const KunSelectField = <V extends string | number>({
  options,
  selectionMode,
  selectedKeys,
  onKeys,
  label,
  'aria-label': ariaLabel,
  placeholder,
  size,
  radius,
  className,
  classNames,
  startContent,
  isInvalid: isInvalidProp,
  errorMessage: errorMessageProp,
  isRequired,
  isDisabled = false,
  id
}: KunSelectFieldProps<V>) => {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)

  // 选项表不变就不重建集合与禁用键 (每次给新的会让 react-stately 重建整个集合)
  const items = useMemo(() => kunSelectItems(options), [options])
  const disabledKeys = useMemo(() => kunSelectDisabledKeys(options), [options])

  const ariaProps = {
    id,
    label,
    'aria-label': ariaLabel,
    placeholder,
    isDisabled,
    isRequired,
    isInvalid: isInvalidProp,
    errorMessage: errorMessageProp,
    // v2 没有 Form 上下文时取 native (隐藏的原生 select 带 required)
    validationBehavior: 'native' as const,
    disabledKeys
  }
  const state = useSelectState({
    ...ariaProps,
    selectionMode,
    value:
      selectionMode === 'single' ? (selectedKeys[0] ?? null) : selectedKeys,
    onChange: (value) =>
      onKeys(value === null ? [] : Array.isArray(value) ? value : [value]),
    children: items
  })
  const {
    labelProps,
    triggerProps,
    valueProps,
    menuProps,
    errorMessageProps,
    hiddenSelectProps,
    isInvalid,
    validationErrors
  } = useSelect(ariaProps, state, triggerRef)

  // 按下触发器: 照 v2 开关 (见文件头)
  const onPressStart = (e: PressEvent) => {
    if (kunSelectTogglesOnPressStart(e.pointerType) && !isDisabled) {
      const trigger = e.target as HTMLElement
      trigger.focus({ preventScroll: true })
      state.toggle(e.pointerType === 'virtual' ? 'first' : null)
    }
  }
  const { buttonProps, isPressed } = useButton(
    { ...triggerProps, onPressStart },
    triggerRef
  )
  const { focusProps, isFocused, isFocusVisible } = useFocusRing()
  const { hoverProps, isHovered } = useHover({ isDisabled })

  const errorMessage = errorMessageProp || validationErrors.join(' ')
  const hasValue = state.selectedItems.length > 0
  const isFilled = state.isOpen || !!placeholder || hasValue || !!startContent

  const slots = v2Slots(v2Select, {
    size,
    radius,
    isDisabled,
    isRequired,
    isInvalid,
    labelPlacement: 'outside',
    disableAnimation: false
  })
  // 标签取 input 表 outside-top 的类 (取值与 textField.tsx 交给表的相同, 只用 label 这一个槽)
  const labelClass = v2Slots(v2Input, {
    variant: undefined,
    size,
    fullWidth: undefined,
    isDisabled,
    isRequired,
    isInvalid,
    isClearable: false,
    isMultiline: false,
    labelPlacement: 'outside-top',
    disableAnimation: false
  }).label

  // 浮层关上后放完退场动画才卸载, 其间列表照旧画着
  const listView = (
    <KunListView state={state} options={menuProps} listRef={listRef} />
  )
  useKunScrollOverflow(wrapperRef, listView, 15)

  return (
    // data-has-label / data-has-label-outside 不写: select 表 outside 落点的 base 带一条
    // data-[has-label=true]:mt-* (给浮在框上方的绝对定位标签留位置), 标签现在占自己的位置
    <div
      data-slot="base"
      data-filled={dataAttr(isFilled)}
      data-has-value={dataAttr(hasValue)}
      data-has-helper={dataAttr(!!errorMessage)}
      data-invalid={dataAttr(isInvalid)}
      className={cn(slots.base, className)}
    >
      <HiddenSelect {...hiddenSelectProps} />
      {label ? (
        <label
          {...labelProps}
          data-slot="label"
          className={cn(labelClass, classNames?.label)}
        >
          {label}
        </label>
      ) : null}
      <div data-slot="mainWrapper" className={slots.mainWrapper}>
        <button
          ref={triggerRef}
          {...mergeProps(buttonProps, focusProps, hoverProps)}
          data-slot="trigger"
          data-open={dataAttr(state.isOpen)}
          data-disabled={dataAttr(isDisabled)}
          data-focus={dataAttr(isFocused)}
          data-pressed={dataAttr(isPressed)}
          data-focus-visible={dataAttr(isFocusVisible)}
          data-hover={dataAttr(isHovered)}
          className={slots.trigger}
        >
          <div data-slot="innerWrapper" className={slots.innerWrapper}>
            {startContent}
            <span {...valueProps} data-slot="value" className={slots.value}>
              {hasValue
                ? state.selectedItems.map((item) => item.textValue).join(', ')
                : placeholder}
            </span>
          </div>
          <ChevronDownIcon
            data-slot="selectorIcon"
            data-open={dataAttr(state.isOpen)}
            className={slots.selectorIcon}
          />
        </button>
        {isInvalid && errorMessage ? (
          <div data-slot="helperWrapper" className={slots.helperWrapper}>
            <div
              {...errorMessageProps}
              data-slot="error-message"
              className={slots.errorMessage}
            >
              {errorMessage}
            </div>
          </div>
        ) : null}
      </div>
      <KunPositionedOverlay
        state={state}
        triggerRef={triggerRef}
        scrollRef={listRef}
        placement="bottom"
        offset={5}
        shouldBlockScroll
        shouldContainFocus={false}
        aria-labelledby={menuProps['aria-labelledby'] || undefined}
        classNames={{
          // 与锚点同宽: RAC 把量到的锚点宽度写成定位元素上的 --trigger-width, base 继承它取宽,
          // 定位元素按内容收缩
          base: cn(POPOVER.base, 'w-(--trigger-width)'),
          content: cn(POPOVER.content, slots.popoverContent)
        }}
      >
        <div
          ref={wrapperRef}
          data-slot="listboxWrapper"
          className={cn(kunScrollShadowClass(true), slots.listboxWrapper)}
          data-orientation="vertical"
          style={LISTBOX_WRAPPER_STYLE}
        >
          {listView}
        </div>
      </KunPositionedOverlay>
    </div>
  )
}

export const KunSelect = <V extends string | number>({
  options,
  value,
  onValueChange,
  ...chrome
}: KunSelectProps<V>) => (
  <KunSelectField
    {...chrome}
    options={options}
    selectionMode="single"
    selectedKeys={value === null ? [] : [kunSelectKey(value)]}
    onKeys={(keys) => {
      const next = kunResolveSingleSelection(keys, options, value)
      if (next !== undefined) {
        onValueChange(next)
      }
    }}
  />
)

export const KunMultiSelect = <V extends string | number>({
  options,
  values,
  onValuesChange,
  allowEmpty = true,
  ...chrome
}: KunMultiSelectProps<V>) => (
  <KunSelectField
    {...chrome}
    options={options}
    selectionMode="multiple"
    selectedKeys={values.map(kunSelectKey)}
    onKeys={(keys) => {
      const next = kunResolveMultiSelection(keys, options, values, allowEmpty)
      if (next !== undefined) {
        onValuesChange(next)
      }
    }}
  />
)
