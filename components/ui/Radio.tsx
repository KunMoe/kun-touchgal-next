'use client'

import { createContext, useContext, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import {
  mergeProps,
  useFocusRing,
  useHover,
  useRadio,
  useRadioGroup
} from 'react-aria'
import { useRadioGroupState } from 'react-stately'
import type { RadioGroupState } from 'react-stately'
import { v2Slots } from './v2/engine'
import { v2Radio, v2RadioGroup } from './v2/radio.gen'

// 单选组与单选项。行为取 react-aria 的 useRadioGroup / useRadio 与 useFocusRing、useHover (v2 的
// use-radio.ts / use-radio-group.ts 由同样的 hook 组成), 外观取冻结的 v2 radio 表 (v2 口味: 状态属性
// 由这里照 v2 的写法自己写)。不用 react-aria-components 的 Radio: v2 的 <input> 是 label 的直接子元素、
// 盖满整个单选项并带 hiddenInput 槽的类, RAC 把它包进 VisuallyHidden。
// v2 的校验方式默认是 native (HeroUIProvider 没给 validationBehavior), 这里照传, 与 v2 一样

const dataAttr = (value: boolean) => (value ? 'true' : undefined)

interface RadioGroupContextValue {
  state: RadioGroupState
  isInvalid: boolean
}

const RadioGroupContext = createContext<RadioGroupContextValue | null>(null)

// 组的可访问名二选一: 可见标签 (label) 或 aria-label。都没有的单选组读屏念不出它在选什么
// (与业主裁定 5 补名字的开关同类), 写成类型让漏写的编译不过
type RadioGroupName =
  | { label: string; 'aria-label'?: never }
  | { label?: never; 'aria-label': string }

export type RadioGroupProps = RadioGroupName & {
  value: string
  onValueChange: (value: string) => void
  isInvalid?: boolean
  errorMessage?: string
  children: ReactNode
}

// DOM 与 v2 逐个对应: div(base) > [span(label)] + div(wrapper, role=presentation) + 出错且有文案时的
// div(errorMessage)。调用点没用 description, 这个槽不渲染
export const RadioGroup = ({
  label,
  'aria-label': ariaLabel,
  value,
  onValueChange,
  isInvalid: isInvalidProp,
  errorMessage,
  children
}: RadioGroupProps) => {
  const ariaProps = {
    label,
    'aria-label': ariaLabel,
    value,
    onChange: onValueChange,
    isInvalid: isInvalidProp,
    errorMessage,
    validationBehavior: 'native' as const
  }
  const state = useRadioGroupState(ariaProps)
  const { radioGroupProps, labelProps, errorMessageProps, isInvalid } =
    useRadioGroup(ariaProps, state)
  // 单选组的表里 isInvalid 与 disableAnimation 只影响不渲染的 description 槽
  const slots = v2Slots(v2RadioGroup, {})

  return (
    <div {...radioGroupProps} className={slots.base}>
      {label && (
        <span {...labelProps} className={slots.label}>
          {label}
        </span>
      )}
      <div
        className={slots.wrapper}
        role="presentation"
        data-orientation="vertical"
      >
        <RadioGroupContext value={{ state, isInvalid }}>
          {children}
        </RadioGroupContext>
      </div>
      {isInvalid && errorMessage && (
        <div {...errorMessageProps} className={slots.errorMessage}>
          {errorMessage}
        </div>
      )}
    </div>
  )
}

export interface RadioProps {
  value: string
  children: ReactNode
}

// DOM 与 v2 逐个对应: label(base) > input(hiddenInput) + span(wrapper) > span(control), 之后是
// div(labelWrapper) > span(label)。只写表里读得到的状态属性 (selected / hover-unselected / pressed /
// focus-visible)
export const Radio = ({ value, children }: RadioProps) => {
  const group = useContext(RadioGroupContext)
  if (!group) {
    throw new Error('Radio 只能放在 RadioGroup 里')
  }
  const inputRef = useRef<HTMLInputElement>(null)
  const labelId = useId()
  const { inputProps, isSelected, isDisabled, isPressed } = useRadio(
    { value, children, 'aria-labelledby': labelId },
    group.state,
    inputRef
  )
  const { focusProps, isFocusVisible } = useFocusRing()
  const { hoverProps, isHovered } = useHover({ isDisabled })
  // disableAnimation 在表里没有默认值, v2 运行时总传 false: 不传就没有选中与按下的过渡
  const slots = v2Slots(v2Radio, {
    isDisabled,
    isInvalid: group.isInvalid,
    disableAnimation: false
  })

  return (
    <label
      {...hoverProps}
      className={slots.base}
      data-selected={dataAttr(isSelected)}
      data-hover-unselected={dataAttr(isHovered && !isSelected)}
      data-pressed={dataAttr(isPressed)}
      data-focus-visible={dataAttr(isFocusVisible)}
    >
      <input
        {...mergeProps(inputProps, focusProps)}
        ref={inputRef}
        className={slots.hiddenInput}
      />
      <span aria-hidden="true" className={slots.wrapper}>
        <span className={slots.control} />
      </span>
      <div className={slots.labelWrapper}>
        <span id={labelId} className={slots.label}>
          {children}
        </span>
      </div>
    </label>
  )
}
