'use client'

import { usePress } from 'react-aria'
import { CloseFilledIcon } from './icons'
import { useKunTextField } from './textField'
import type { KunTextFieldInputOnly, KunTextFieldProps } from './textField'

// 单行输入框: v2 Input 的属性词汇与外观, 实现在 textField.tsx (行为取 react-aria 的 hook, 外观取冻结的
// v2 input 表)。调用点 (服务端与客户端模块都一样) 从这里拿, 不直接从 '@heroui/react' 导入
// (lint 的 kun/inv-heroui-06)。带 hook, 所以是 'use client' 模块
export type InputProps = KunTextFieldProps<HTMLInputElement> &
  KunTextFieldInputOnly<HTMLInputElement> & {
    // 调用点写到的取值
    type?: 'text' | 'email' | 'password' | 'number' | 'file'
  }

export const Input = (props: InputProps) => {
  const field = useKunTextField(props, false)
  const { startContent, endContent, isReadOnly } = props

  // 清除钮: v2 的 usePress + 不进 Tab 序 (Esc 是键盘上的清除方式)。按完把焦点放回输入框。
  // 读屏名用中文 (v2 是英文的 clear input; 站点是中文界面, spinner 也已改成「加载中」)
  const { pressProps } = usePress({
    isDisabled: field.isDisabled || !!isReadOnly,
    onPress: () => {
      field.clear()
      field.domRef.current?.focus()
    }
  })

  // 可清除时 endContent 画在清除钮里 (v2 如此; 调用点没有两者同用的)
  const end = field.isClearable ? (
    <button
      type="button"
      tabIndex={-1}
      disabled={field.isDisabled}
      aria-label="清空输入"
      data-slot="clear-button"
      className={field.slots.clearButton}
      {...pressProps}
    >
      {endContent || <CloseFilledIcon />}
    </button>
  ) : (
    endContent
  )

  // v2 outside-top / outside 的结构: 标签在 main-wrapper 之前 (只有 outside-top 有标签)
  return (
    <div {...field.baseProps}>
      {field.labelElement}
      <div data-slot="main-wrapper" className={field.slots.mainWrapper}>
        <div {...field.inputWrapperProps}>
          <div {...field.innerWrapperProps}>
            {startContent}
            <input {...field.fieldElementProps} />
            {end}
          </div>
        </div>
        {field.helperElement}
      </div>
    </div>
  )
}
