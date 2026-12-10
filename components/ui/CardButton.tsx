'use client'

import { useRef } from 'react'
import type { HTMLAttributes, Ref } from 'react'
import { mergeProps, mergeRefs, useFocusRing, usePress } from 'react-aria'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Card } from './v2/card.gen'

// 只给 Card.tsx 用: <Card isPressable onPress> 渲染成的按钮卡片。v2 (use-card.ts) 在这里是
// <button role="button" tabIndex 0>, 按压与焦点环由 react-aria 给出, 状态写成 v2 的 data-pressed /
// data-focus / data-focus-visible, 所以直接用 v2 口味的表。allowTextSelectionOnPress 照 v2:
// 按住卡片时不禁用页面的文字选择。没有水波纹 (所有者裁定去掉)
interface Props extends HTMLAttributes<HTMLButtonElement> {
  shadow?: 'none'
  onPress: () => void
  ref?: Ref<HTMLButtonElement>
}

export const KunCardButton = ({
  shadow,
  onPress,
  className,
  ref,
  ...rest
}: Props) => {
  const domRef = useRef<HTMLButtonElement>(null)
  const { pressProps, isPressed } = usePress({
    onPress,
    allowTextSelectionOnPress: true,
    ref: domRef
  })
  const { focusProps, isFocused, isFocusVisible } = useFocusRing()
  const base = v2Slots(v2Card, { shadow, isPressable: true }).base
  return (
    <button
      type="button"
      tabIndex={0}
      data-pressed={isPressed || undefined}
      data-focus={isFocused || undefined}
      data-focus-visible={isFocusVisible || undefined}
      {...mergeProps(pressProps, focusProps, { role: 'button' }, rest)}
      ref={mergeRefs(domRef, ref)}
      className={cn(base, className)}
    />
  )
}
