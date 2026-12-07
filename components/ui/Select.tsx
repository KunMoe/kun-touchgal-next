'use client'

import { Select, SelectItem } from '@heroui/react'
import {
  kunResolveMultiSelection,
  kunResolveSingleSelection,
  kunSelectKey
} from './selectValue'
import type { SelectProps } from '@heroui/react'
import type { PointerEvent } from 'react'
import type { KunSelectOption } from './selectValue'

export type { KunSelectOption } from './selectValue'

// HeroUI 的 Select 只经这两个组件用 (kun/inv-heroui-01): 选项是一张表, 取值按表回查 (规则与理由在
// selectValue.ts)。SelectItem 是集合标记, react-stately 直接读它的静态方法, 外面包一层组件就
// 认不出来, 所以由这里按选项表渲染, 不对外暴露 children。
//
// 单选不写 disallowEmptySelection。「清不掉」靠的是始终受控加按表回查, 不靠这个属性:
// react-stately 只在切换与清除两条路上看它, setSelectedKeys 不看。HeroUI 那个隐藏的原生
// select 的 onChange 走的就是 setSelectedKeys, 还把 e.target.value 这个字符串逐字符当键迭代:
// 被填成空项时报空集, 值是 '12' 时报的是其中第一个恰好是键的字符。写上这个属性反而改了键盘的手感: 焦点在已选项上
// 按 Enter 成了空操作, 菜单留着不关 (实测); 不写时 HeroUI 报一次空集并关上菜单, 空集在这里被丢掉,
// 值不变。多选的 allowEmpty={false} 仍交给它: 多选选中不关菜单, 没有这层差别

// 外观属性的名单, 按调用点实际用到的列; 缺哪个往这里加。运行时也按它逐个取, 不用 ...rest:
// JSX 的展开不做多余属性检查, <KunSelect {...register('x')} /> 过得了 tsc, 用 rest 就会把
// onChange / ref / name 原样交给 HeroUI, 取值又可以绕开选项表 (HeroUI 的 onChange 给的正是
// 逗号拼出来的字符串, 空集时是空串)
const KUN_SELECT_CHROME = [
  'label',
  'aria-label',
  'placeholder',
  'size',
  'radius',
  'className',
  'classNames',
  'labelPlacement',
  'startContent',
  'isInvalid',
  'errorMessage',
  'isRequired',
  'isDisabled',
  'id'
] as const satisfies readonly (keyof SelectProps)[]

type KunSelectChromeKey = (typeof KUN_SELECT_CHROME)[number]

// 取值相关的属性在类型上写成 never: 展开一个带着它们的对象时 tsc 也报
type KunSelectChrome = Pick<SelectProps, KunSelectChromeKey> & {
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

const chromeOf = (props: KunSelectChrome) => {
  const chrome: Partial<Record<KunSelectChromeKey, unknown>> = {}
  for (const key of KUN_SELECT_CHROME) {
    if (key in props) {
      chrome[key] = props[key]
    }
  }
  return chrome as Pick<SelectProps, KunSelectChromeKey>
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

const renderItems = <V extends string | number>(
  options: readonly KunSelectOption<V>[]
) =>
  options.map((option) => (
    <SelectItem
      key={kunSelectKey(option.value)}
      textValue={option.textValue ?? option.label}
      className={option.className}
    >
      {option.description ? (
        <div className="flex flex-col">
          <span className="text">{option.label}</span>
          <span className="text-small text-default-500">
            {option.description}
          </span>
        </div>
      ) : (
        option.label
      )}
    </SelectItem>
  ))

// 鼠标 (触控笔) 按下触发器时先把焦点交给它。列表的 FocusScope 在第一次渲染时记下当前焦点, 关上后
// 还给它 (Tab 移出列表也从它往后找); react-aria 的 useMenuTrigger 在 onPressStart 里先聚焦触发器
// 正是为此, HeroUI 的 use-aria-multiselect 换掉这个 onPressStart 时把这一步丢了 (上游 2.4.21 仍然
// 如此)。触发器又带着 preventFocusOnPress, 按下时焦点被还给按下之前的元素, 列表关上后焦点就回到那里
// (弹窗里是弹窗本身)。这个 pointerdown 接在 HeroUI 自己的按压处理之后、列表渲染之前; 触屏走
// useMenuTrigger 的 onPress, 那里已经聚焦
const focusTriggerOnPress = (e: PointerEvent<HTMLElement>) => {
  if (e.button === 0 && e.pointerType !== 'touch') {
    e.currentTarget.focus({ preventScroll: true })
  }
}

// 列表里按 Esc 只关列表、不动选择。react-aria 的 useSelectableCollection 默认在有选中项时把 Esc 当成
// 「清空选择」并截住这个按键 (escapeKeyBehavior 'clearSelection'): 多选把空集报上来、列表留着, 第二下
// Esc 才关; 单选报的空集在这里被丢掉, 列表是 HeroUI 单选「选择一变就关」顺带关上的。设成 'none' 后
// 按键交给浮层自己的 Esc 处理, 两种模式都只是关列表。它经 listboxProps → Listbox → useListBox →
// useSelectableList 原样传到 useSelectableCollection
const KUN_SELECT_LISTBOX: SelectProps['listboxProps'] = {
  escapeKeyBehavior: 'none'
}

// 没有禁用项时不传: 每次渲染给一个新的空数组会让 HeroUI 重建禁用键集合
const disabledKeysOf = <V extends string | number>(
  options: readonly KunSelectOption<V>[]
) => {
  const keys = options
    .filter((option) => option.isDisabled)
    .map((option) => kunSelectKey(option.value))
  return keys.length > 0 ? keys : undefined
}

export const KunSelect = <V extends string | number>(
  props: KunSelectProps<V>
) => {
  const { options, value, onValueChange } = props
  return (
    <Select
      {...chromeOf(props)}
      selectionMode="single"
      selectedKeys={value === null ? [] : [kunSelectKey(value)]}
      disabledKeys={disabledKeysOf(options)}
      listboxProps={KUN_SELECT_LISTBOX}
      onPointerDown={focusTriggerOnPress}
      onSelectionChange={(keys) => {
        const next = kunResolveSingleSelection(keys, options, value)
        if (next !== undefined) {
          onValueChange(next)
        }
      }}
    >
      {renderItems(options)}
    </Select>
  )
}

export const KunMultiSelect = <V extends string | number>(
  props: KunMultiSelectProps<V>
) => {
  const { options, values, onValuesChange, allowEmpty = true } = props
  return (
    <Select
      {...chromeOf(props)}
      selectionMode="multiple"
      disallowEmptySelection={!allowEmpty}
      selectedKeys={values.map(kunSelectKey)}
      disabledKeys={disabledKeysOf(options)}
      listboxProps={KUN_SELECT_LISTBOX}
      onPointerDown={focusTriggerOnPress}
      onSelectionChange={(keys) => {
        const next = kunResolveMultiSelection(keys, options, values, allowEmpty)
        if (next !== undefined) {
          onValuesChange(next)
        }
      }}
    >
      {renderItems(options)}
    </Select>
  )
}
