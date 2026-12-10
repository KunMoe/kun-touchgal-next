'use client'

import { createContext, useContext, useId, useRef } from 'react'
import type { ReactElement, ReactNode, RefObject } from 'react'
import {
  mergeProps,
  useCheckbox,
  useCheckboxGroup,
  useCheckboxGroupItem,
  useFocusRing,
  useHover
} from 'react-aria'
import type { CheckboxAria } from 'react-aria'
import { useCheckboxGroupState, useToggleState } from 'react-stately'
import type { CheckboxGroupState } from 'react-stately'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Checkbox, v2CheckboxGroup } from './v2/checkbox.gen'

// 复选框与复选框组。行为取 react-aria 的 useCheckbox / useCheckboxGroupItem / useCheckboxGroup 与
// useFocusRing、useHover (v2 的 use-checkbox.ts 由同样的 hook 组成), 外观取冻结的 v2 checkbox 表
// (v2 口味: 状态属性由这里照 v2 的写法自己写)。不用 react-aria-components 的 Checkbox: v2 的 <input>
// 是 label 的直接子元素、盖满整个复选框并带 hiddenInput 槽的类, RAC 把它包进 VisuallyHidden。
// DOM 与 v2 逐个对应: label(base) > input(hiddenInput) + span(wrapper) > svg(icon), 之后是有文字时的
// span(label)。状态属性只写表里读得到的 (selected / hover / pressed / focus-visible), 外加 v2 的
// data-indeterminate: 半选时 data-selected 同样是 true, 标记里只有它分得出半选与全选。
// v2 的校验方式默认是 native (HeroUIProvider 没给 validationBehavior), 这里照传, 与 v2 一样

// 可访问名二选一: 可见文字 (children) 或 aria-label (后台卡片上的选择框只有 aria-label)。
// 表格的行选择框另带 aria-labelledby (「自己的 id + 行头单元格的 id」, 念出「选择 + 行名」),
// 它引用的自己仍要靠 aria-label 取名, 所以只能与 aria-label 同写
type CheckboxName =
  | {
      children: string | ReactElement
      'aria-label'?: never
      'aria-labelledby'?: never
    }
  | { children?: never; 'aria-label': string; 'aria-labelledby'?: string }

export type CheckboxProps = CheckboxName & {
  isSelected?: boolean
  // 表格的全选框在部分行被选中时用: 画横线、input.indeterminate 为 true
  isIndeterminate?: boolean
  onValueChange?: (isSelected: boolean) => void
  isDisabled?: boolean
  // 写在 <input> 上, 供 aria-labelledby 引用 (表格的行选择框)
  id?: string
  // 只在 CheckboxGroup 里有意义: 勾上时加进组的 value 数组的值
  value?: string
  className?: string
}

const dataAttr = (value: boolean) => (value ? 'true' : undefined)

const CheckboxGroupContext = createContext<CheckboxGroupState | null>(null)

// v2 的 CheckIcon: 勾选时 stroke-dashoffset 从 66 走到 44, 0.2s 之后画出对勾
const CheckIcon = ({
  isSelected,
  className
}: {
  isSelected: boolean
  className: string
}) => (
  <svg
    aria-hidden="true"
    fill="none"
    role="presentation"
    stroke="currentColor"
    strokeDasharray={22}
    strokeDashoffset={isSelected ? 44 : 66}
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={2}
    style={
      isSelected
        ? { transition: 'stroke-dashoffset 250ms linear 0.2s' }
        : undefined
    }
    viewBox="0 0 17 18"
    className={className}
  >
    <polyline points="1 9 7 14 15 4" />
  </svg>
)

// v2 的 IndeterminateIcon: 半选时换掉对勾 (外层 span 已经 aria-hidden)
const IndeterminateIcon = ({ className }: { className: string }) => (
  <svg
    stroke="currentColor"
    strokeWidth={3}
    viewBox="0 0 24 24"
    className={className}
  >
    <line x1="21" x2="3" y1="12" y2="12" />
  </svg>
)

interface CheckboxViewProps {
  aria: CheckboxAria
  inputRef: RefObject<HTMLInputElement | null>
  labelId: string
  isIndeterminate: boolean
  className?: string
  children?: ReactNode
}

const CheckboxView = ({
  aria,
  inputRef,
  labelId,
  isIndeterminate,
  className,
  children
}: CheckboxViewProps) => {
  const { inputProps, isSelected, isDisabled, isInvalid, isPressed } = aria
  const { focusProps, isFocusVisible } = useFocusRing()
  const { hoverProps, isHovered } = useHover({ isDisabled })
  // disableAnimation 在表里没有默认值, v2 运行时总传 false: 不传就没有勾选与按下的过渡
  const slots = v2Slots(v2Checkbox, {
    isDisabled,
    isInvalid,
    disableAnimation: false
  })

  return (
    <label
      {...hoverProps}
      className={cn(slots.base, className)}
      data-selected={dataAttr(isSelected || isIndeterminate)}
      data-indeterminate={dataAttr(isIndeterminate)}
      data-hover={dataAttr(isHovered)}
      data-pressed={dataAttr(isPressed)}
      data-focus-visible={dataAttr(isFocusVisible)}
    >
      <input
        {...mergeProps(inputProps, focusProps)}
        ref={inputRef}
        className={slots.hiddenInput}
      />
      <span aria-hidden="true" className={slots.wrapper}>
        {isIndeterminate ? (
          <IndeterminateIcon className={slots.icon} />
        ) : (
          <CheckIcon isSelected={isSelected} className={slots.icon} />
        )}
      </span>
      {children !== undefined && (
        <span id={labelId} className={slots.label}>
          {children}
        </span>
      )}
    </label>
  )
}

// 可访问名: 有文字时指向文字所在的 span, 否则用 aria-label (与调用方给的 aria-labelledby)。v2 另外
// 把字符串 children 抄进 aria-label、元素 children 时写一个空格, 算出来的名字与这里相同。
// 组里组外共用, 半选与 id 两边一样交给 hook (useCheckbox 据 isIndeterminate 设 input.indeterminate)
const useInputProps = (props: CheckboxProps) => {
  const labelId = useId()
  return {
    labelId,
    inputProps: {
      id: props.id,
      'aria-label': props['aria-label'],
      'aria-labelledby':
        props.children === undefined ? props['aria-labelledby'] : labelId,
      isIndeterminate: props.isIndeterminate,
      isDisabled: props.isDisabled,
      validationBehavior: 'native' as const
    }
  }
}

const SingleCheckbox = (props: CheckboxProps) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const { labelId, inputProps } = useInputProps(props)
  const ariaProps = {
    ...inputProps,
    isSelected: props.isSelected,
    onChange: props.onValueChange
  }
  const state = useToggleState(ariaProps)
  const aria = useCheckbox(ariaProps, state, inputRef)

  return (
    <CheckboxView
      aria={aria}
      inputRef={inputRef}
      labelId={labelId}
      isIndeterminate={props.isIndeterminate ?? false}
      className={props.className}
    >
      {props.children}
    </CheckboxView>
  )
}

const GroupCheckbox = ({
  groupState,
  ...props
}: CheckboxProps & { groupState: CheckboxGroupState }) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const { labelId, inputProps } = useInputProps(props)
  const aria = useCheckboxGroupItem(
    {
      ...inputProps,
      // v2 的 value 默认是空串
      value: props.value ?? ''
    },
    groupState,
    inputRef
  )

  return (
    <CheckboxView
      aria={aria}
      inputRef={inputRef}
      labelId={labelId}
      isIndeterminate={props.isIndeterminate ?? false}
      className={props.className}
    >
      {props.children}
    </CheckboxView>
  )
}

// 组里与组外走两套 hook (组里的勾选状态在组的 state 里), 在这里分开, 各自的 hook 调用顺序固定
export const Checkbox = (props: CheckboxProps) => {
  const groupState = useContext(CheckboxGroupContext)
  return groupState ? (
    <GroupCheckbox {...props} groupState={groupState} />
  ) : (
    <SingleCheckbox {...props} />
  )
}

export interface CheckboxGroupProps {
  label: string
  value: string[]
  onValueChange: (value: string[]) => void
  orientation?: 'horizontal' | 'vertical'
  children: ReactNode
}

// DOM 与 v2 逐个对应: div(base) > span(label) + div(wrapper, role=presentation)。调用点没用
// description / errorMessage, 这两个槽不渲染
export const CheckboxGroup = ({
  label,
  value,
  onValueChange,
  orientation = 'vertical',
  children
}: CheckboxGroupProps) => {
  const ariaProps = {
    label,
    value,
    onChange: onValueChange,
    validationBehavior: 'native' as const
  }
  const state = useCheckboxGroupState(ariaProps)
  const { groupProps, labelProps } = useCheckboxGroup(ariaProps, state)
  const slots = v2Slots(v2CheckboxGroup, {})

  return (
    <div {...groupProps} className={slots.base}>
      <span {...labelProps} className={slots.label}>
        {label}
      </span>
      <div
        className={slots.wrapper}
        role="presentation"
        data-orientation={orientation}
      >
        <CheckboxGroupContext value={state}>{children}</CheckboxGroupContext>
      </div>
    </div>
  )
}
