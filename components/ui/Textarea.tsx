'use client'

import { useKunTextareaAutosize } from './textareaAutosize'
import { useKunTextField } from './textField'
import type { KunTextFieldProps } from './textField'

// 多行输入框: v2 Textarea 的属性词汇与外观, 实现在 textField.tsx; 随内容增高在 textareaAutosize.ts。
// 调用点 (服务端与客户端模块都一样) 从这里拿, 不直接从 '@heroui/react' 导入 (lint 的
// kun/inv-heroui-06)。带 hook, 所以是 'use client' 模块
export type TextareaProps = KunTextFieldProps<HTMLTextAreaElement> & {
  // 行数的上下限, 缺省与 v2 相同 (3 / 8)
  minRows?: number
  maxRows?: number
}

export const Textarea = ({
  minRows = 3,
  maxRows = 8,
  ...props
}: TextareaProps) => {
  const field = useKunTextField(props, true)
  const autosize = useKunTextareaAutosize(field.domRef, minRows, maxRows)

  // v2 textarea.tsx 的结构: 标签在输入框外层之前, 说明 / 错误在 base 里 (没有 main-wrapper)
  return (
    <div {...field.baseProps}>
      {field.labelElement}
      <div {...field.inputWrapperProps}>
        <div {...field.innerWrapperProps}>
          <textarea
            {...field.fieldElementProps}
            data-hide-scroll={autosize.hideScroll}
            style={autosize.style}
          />
        </div>
      </div>
      {field.helperElement}
    </div>
  )
}
