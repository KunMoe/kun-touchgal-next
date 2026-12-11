'use client'

import { createContext, useContext, useRef } from 'react'
import { useOverlayTrigger } from 'react-aria'
import { useOverlayTriggerState } from 'react-stately'
import { cn } from '~/utils/cn'
import { KunOverlayTrigger } from './overlay/OverlayTrigger'
import { KunPositionedOverlay } from './overlay/PositionedOverlay'
import { v2Slots } from './v2/engine'
import { v2Popover } from './v2/popover.gen'
import type { ReactElement, ReactNode, RefObject } from 'react'
import type { OverlayTriggerState } from 'react-stately'
import type { KunButtonProps } from './Button'
import type { KunTriggerAttributes } from './overlay/OverlayTrigger'
import type { KunPositionedOverlayProps } from './overlay/PositionedOverlay'
import type { KunPlacement } from './overlay/placement'

// 气泡: 调用点照旧写 <Popover><PopoverTrigger><KunButton /></PopoverTrigger><PopoverContent /></Popover>
// 与 v2 的属性词汇, 实现是 ./overlay 的定位浮层加冻结的 v2 类名表 (默认变体: default 色、lg 圆角、
// md 尺寸与阴影)。只收调用点用到的属性, 其余 v2 属性 (showArrow、backdrop、shouldBlockScroll 等)
// 写上就编译不过。
interface PopoverProps {
  isOpen?: boolean
  onOpenChange?: (isOpen: boolean) => void
  // 默认值是 v2 的
  placement?: KunPlacement
  offset?: number
  children: ReactNode
}

interface PopoverState {
  state: OverlayTriggerState
  triggerRef: RefObject<HTMLButtonElement | null>
  triggerProps: KunTriggerAttributes
  overlayId: string | undefined
  placement: KunPlacement
  offset: number | undefined
}

const PopoverStateContext = createContext<PopoverState | null>(null)

const SLOTS = v2Slots(v2Popover, {})

export const Popover = ({
  isOpen,
  onOpenChange,
  placement = 'top',
  offset,
  children
}: PopoverProps) => {
  const state = useOverlayTriggerState({ isOpen, onOpenChange })
  const triggerRef = useRef<HTMLButtonElement>(null)
  // 按压只走触发器的 onPress (state.toggle), 这里只留 aria-* 交给子元素
  const {
    triggerProps: { onPress: _toggle, ...triggerProps },
    overlayProps
  } = useOverlayTrigger({ type: 'dialog' }, state, triggerRef)

  return (
    <PopoverStateContext.Provider
      value={{
        state,
        triggerRef,
        // react-aria 只给菜单与列表框写 aria-haspopup, v2 的气泡触发器写 dialog, 照写
        triggerProps: { ...triggerProps, 'aria-haspopup': 'dialog' },
        overlayId: overlayProps.id,
        placement,
        offset
      }}
    >
      {children}
    </PopoverStateContext.Provider>
  )
}

export const PopoverTrigger = ({
  children
}: {
  children: ReactElement<KunButtonProps>
}) => {
  const { state, triggerRef, triggerProps } = useContext(PopoverStateContext)!
  return (
    <KunOverlayTrigger
      triggerProps={triggerProps}
      triggerRef={triggerRef}
      onPress={state.toggle}
      className={SLOTS.trigger}
    >
      {children}
    </KunOverlayTrigger>
  )
}

interface PopoverContentProps {
  className?: string
  'aria-label'?: string
  children: KunPositionedOverlayProps['children']
}

// className 落在内容层 (content), 与 v2 相同
export const PopoverContent = ({
  className,
  'aria-label': ariaLabel,
  children
}: PopoverContentProps) => {
  const { state, triggerRef, overlayId, placement, offset } =
    useContext(PopoverStateContext)!
  return (
    <KunPositionedOverlay
      state={state}
      triggerRef={triggerRef}
      placement={placement}
      offset={offset}
      id={overlayId}
      aria-label={ariaLabel}
      classNames={{ base: SLOTS.base, content: cn(SLOTS.content, className) }}
    >
      {children}
    </KunPositionedOverlay>
  )
}
