'use client'

import { cloneElement, useId } from 'react'
import type { ReactElement, Ref } from 'react'
import { mergeProps, useFocusRing, useObjectRef, useSwitch } from 'react-aria'
import { useToggleState } from 'react-stately'
import { v2Slots } from './v2/engine'
import { v2Toggle } from './v2/toggle.gen'

// 开关。行为取 react-aria 的 useSwitch + useFocusRing (v2 的 use-switch.ts 就是这两个 hook 拼的),
// 外观取冻结的 v2 toggle 表 (v2 口味: 状态属性由这里照 v2 的写法自己写)。不用 react-aria-components 的
// Switch: v2 的 <input> 是 label 的直接子元素、盖满整个开关并带 hiddenInput 槽的类 (点到哪里都落在它
// 上面), RAC 把 input 包进 VisuallyHidden, 这个槽的类没处放。
// DOM 与 v2 逐个对应: label(base) > input(hiddenInput) + span(wrapper) > [startContent] span(thumb) >
// [thumbIcon], 之后是有文字时的 span(label)。只写表里读得到的三个状态属性 (selected / focus-visible /
// pressed), v2 另写的 data-hover / data-focus / data-disabled 没有类读它, 不写

// 宽高按 SVG 属性的类型收 (string | number), 克隆时写入的是 '1em'
type IconElement = ReactElement<{
  width?: string | number
  height?: string | number
  className?: string
}>

// 可访问名二选一: 可见文字 (children) 或 aria-label。都没有的开关读屏只念「开关」(业主裁定 5 补了四处),
// 写成类型让以后漏写的编译不过
type SwitchName =
  | { children: string | ReactElement; 'aria-label'?: never }
  | { children?: never; 'aria-label': string }

export type SwitchProps = SwitchName & {
  isSelected?: boolean
  defaultSelected?: boolean
  onValueChange?: (isSelected: boolean) => void
  isDisabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  color?: 'primary' | 'warning' | 'danger'
  startContent?: IconElement
  thumbIcon?: IconElement
  // v2 把 ref 交给 <input> (TwoFactorAuth 关掉确认弹窗后拿它把焦点还回开关)
  ref?: Ref<HTMLInputElement>
}

const dataAttr = (value: boolean) => (value ? 'true' : undefined)

// v2 克隆图标时把宽高定成 1em、className 整个换成槽位的类 (图标自己写的 w-4 h-4 / size-3 不生效),
// 照搬才与 v2 同尺寸
const iconProps = (className: string) => ({
  width: '1em',
  height: '1em',
  className
})

export const Switch = ({
  isSelected,
  defaultSelected,
  onValueChange,
  isDisabled = false,
  size,
  color,
  startContent,
  thumbIcon,
  children,
  'aria-label': ariaLabel,
  ref
}: SwitchProps) => {
  const inputRef = useObjectRef(ref)
  const labelId = useId()
  const ariaProps = {
    isSelected,
    defaultSelected,
    isDisabled,
    onChange: onValueChange,
    'aria-label': ariaLabel,
    'aria-labelledby': children === undefined ? undefined : labelId
  }
  const state = useToggleState(ariaProps)
  const { inputProps, isPressed } = useSwitch(ariaProps, state, inputRef)
  const { focusProps, isFocusVisible } = useFocusRing()
  // disableAnimation 在表里没有默认值, v2 运行时总传 false: 不传就没有过渡与按住时拉长的滑块
  const slots = v2Slots(v2Toggle, {
    color,
    size,
    isDisabled,
    disableAnimation: false
  })

  return (
    <label
      className={slots.base}
      data-selected={dataAttr(state.isSelected)}
      data-focus-visible={dataAttr(isFocusVisible)}
      data-pressed={dataAttr(isPressed)}
    >
      <input
        {...mergeProps(inputProps, focusProps)}
        ref={inputRef}
        className={slots.hiddenInput}
      />
      <span aria-hidden="true" className={slots.wrapper}>
        {startContent &&
          cloneElement(startContent, iconProps(slots.startContent))}
        <span className={slots.thumb}>
          {thumbIcon && cloneElement(thumbIcon, iconProps(slots.thumbIcon))}
        </span>
      </span>
      {children !== undefined && (
        <span id={labelId} className={slots.label}>
          {children}
        </span>
      )}
    </label>
  )
}
