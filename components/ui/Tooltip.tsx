'use client'

import {
  cloneElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import {
  OverlayContainer,
  mergeProps,
  mergeRefs,
  useOverlay,
  useOverlayPosition,
  useTooltip,
  useTooltipTrigger
} from 'react-aria'
import { useTooltipTriggerState } from 'react-stately'
import { kunTopLayerProps } from '~/components/kun/toast/topLayer'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Popover } from './v2/popover.gen'
import type { MouseEvent, ReactElement, ReactNode, Ref, RefObject } from 'react'
import type { TooltipTriggerState } from 'react-stately'
import type { V2PopoverSlot } from './v2/popover.gen'

// v2 的 Tooltip (use-tooltip.ts / tooltip.tsx) 换成 react-aria 的 hook + 冻结的 v2 类名表 (popover 表),
// 做法与 v2 相同: 触发器的属性克隆到唯一的子元素上, 不加包裹元素与 role (所以不用 RAC 的 TooltipTrigger);
// 浮层 portal 到 body 下的 div[data-overlay-container], 定位层 (z 100000) > 带 role=tooltip 的 base (箭头是
// 它的 ::before) > content; disableAnimation 时定位层与 base 是同一个元素。
// - Tab 停靠: v2 的 useFocusable 恒给触发器 tabIndex 0, 非交互的触发器 (Chip 的 div、段落、名片) 也能
//   Tab 到、聚焦即开; react-aria 3.54 的 useTooltipTrigger 不再给, 这里补上 (子元素自己写了或提示被禁用时不补)
// - 弹窗打开时外部是 inert 的: portal 的容器登记 top-layer, 弹窗里的提示与名片里的按钮才看得见、点得到。
//   副作用: 点在打开的提示里不再算别的气泡 / 弹窗的「外面」
// - 进出场是 styles/overlay.css 的关键帧, 退场放完才卸载; 只在打开之后挂定位层 (关着的提示不跑
//   useOverlayPosition)
// 只收调用点用到的属性: placement 只有 top / bottom / top-start, color 只有 default / primary / danger,
// size 只有 sm 与不写时的 md, classNames 只有 content; 触发器是一个元素 (v2 把文字子元素包成 <p>, 没有
// 调用点)。trigger、crossOffset、shouldFlip、radius、shadow、defaultOpen、motionProps 等没有调用点, 写了编译不过
type TooltipPlacement = 'top' | 'bottom' | 'top-start'

export interface TooltipProps {
  children: ReactElement
  content: ReactNode
  placement?: TooltipPlacement
  color?: 'default' | 'primary' | 'danger'
  size?: 'sm'
  showArrow?: boolean
  delay?: number
  closeDelay?: number
  offset?: number
  disableAnimation?: boolean
  isDisabled?: boolean
  isOpen?: boolean
  onOpenChange?: (isOpen: boolean) => void
  classNames?: { content?: string[] }
}

// @heroui/aria-utils 的 toReactAriaPlacement
const ARIA_PLACEMENT = {
  top: 'top',
  bottom: 'bottom',
  'top-start': 'top start'
} as const

// @heroui/aria-utils 的 getTransformOrigins: 按 placement 属性取 (翻转之后也不变, 照 v2)
const TRANSFORM_ORIGIN: Record<TooltipPlacement, string> = {
  top: '50% 100%',
  bottom: '50% 0%',
  'top-start': '0% 100%'
}

// @heroui/aria-utils 的 getArrowPlacement: 实际的方向 + 属性里的 start / end
const arrowPlacement = (axis: string | null, placement: TooltipPlacement) =>
  placement === 'top-start' ? `${axis ?? 'top'}-start` : (axis ?? 'top')

export const Tooltip = ({
  children,
  content,
  placement = 'top',
  color,
  size,
  showArrow = false,
  delay = 0,
  closeDelay = 500,
  offset = 7,
  disableAnimation = false,
  isDisabled = false,
  isOpen: isOpenProp,
  onOpenChange,
  classNames
}: TooltipProps) => {
  const isReportedOpenRef = useRef(false)
  const state = useTooltipTriggerState({
    delay,
    closeDelay,
    isOpen: isOpenProp,
    onOpenChange: (isOpen) => {
      isReportedOpenRef.current = isOpen
      onOpenChange?.(isOpen)
    }
  })
  // 受控时宿主直接关掉 (或不接受打开) 不经过 state.close, 而 react-aria 全站共用的「已预热」只在 close 里
  // 冷却: 补调一次, 不然下一个提示不等 delay 就弹出来
  useEffect(() => {
    if (isOpenProp === false && isReportedOpenRef.current) {
      isReportedOpenRef.current = false
      state.close(true)
    }
  })
  const triggerRef = useRef<HTMLElement>(null)
  const { triggerProps, tooltipProps } = useTooltipTrigger(
    { isDisabled },
    state,
    triggerRef
  )
  const tooltipId = tooltipProps.id ?? ''
  const isOpen = state.isOpen && !isDisabled
  const [isMounted, setIsMounted] = useState(isOpen)
  if (isOpen && !isMounted) {
    setIsMounted(true)
  }
  const onExited = useCallback(() => setIsMounted(false), [])

  const childProps = children.props as Record<string, unknown> & {
    ref?: Ref<HTMLElement>
  }
  const trigger = cloneElement(
    children as ReactElement<Record<string, unknown>>,
    {
      ...mergeProps(
        { tabIndex: isDisabled ? undefined : 0 },
        triggerProps,
        childProps
      ),
      ref: mergeRefs(childProps.ref, triggerRef),
      'aria-describedby': isOpen ? tooltipId : undefined
    }
  )

  return (
    <>
      {trigger}
      {(disableAnimation ? isOpen : isMounted) && (
        <OverlayContainer {...kunTopLayerProps}>
          <TooltipOverlay
            state={state}
            isOpen={isOpen}
            id={tooltipId}
            triggerRef={triggerRef}
            placement={placement}
            offset={showArrow ? offset + 3 : offset}
            showArrow={showArrow}
            isDisabled={isDisabled}
            disableAnimation={disableAnimation}
            slots={v2Slots(v2Popover, {
              color,
              size: size ?? 'md',
              radius: 'md',
              shadow: 'sm',
              disableAnimation
            })}
            contentClassName={classNames?.content}
            onExited={onExited}
          >
            {content}
          </TooltipOverlay>
        </OverlayContainer>
      )}
    </>
  )
}

interface TooltipOverlayProps {
  state: TooltipTriggerState
  isOpen: boolean
  id: string
  triggerRef: RefObject<HTMLElement | null>
  placement: TooltipPlacement
  offset: number
  showArrow: boolean
  isDisabled: boolean
  disableAnimation: boolean
  slots: Readonly<Record<V2PopoverSlot, string>>
  contentClassName?: string[]
  onExited: () => void
  children: ReactNode
}

const TooltipOverlay = ({
  state,
  isOpen,
  id,
  triggerRef,
  placement,
  offset,
  showArrow,
  isDisabled,
  disableAnimation,
  slots,
  contentClassName,
  onExited,
  children
}: TooltipOverlayProps) => {
  const overlayRef = useRef<HTMLDivElement>(null)
  const motionRef = useRef<HTMLDivElement>(null)
  // 悬停在提示上 (可交互的名片) 保持打开
  const { tooltipProps } = useTooltip({}, state)
  // 不传 onClose: v2 的提示不随页面滚动关闭
  const { overlayProps: positionProps, placement: axis } = useOverlayPosition({
    isOpen,
    targetRef: triggerRef,
    overlayRef,
    placement: ARIA_PLACEMENT[placement],
    offset,
    shouldFlip: true,
    containerPadding: 12
  })
  // 照 v2 进 react-aria 的浮层栈: 焦点离开提示 (名片里的按钮) 即关, 提示里按 Esc 关
  const { overlayProps } = useOverlay(
    { isOpen, onClose: state.close, shouldCloseOnBlur: true },
    overlayRef
  )

  useLayoutEffect(() => {
    if (isOpen || disableAnimation || !motionRef.current) {
      return
    }
    let isCurrent = true
    void Promise.all(
      motionRef.current.getAnimations().map((run) => run.finished)
    ).then(
      () => {
        if (isCurrent) {
          onExited()
        }
      },
      // 退场途中又悬停回来, 换掉的退场动画会 reject, 提示留着
      () => undefined
    )
    return () => {
      isCurrent = false
    }
  }, [isOpen, disableAnimation, onExited])

  const dataPlacement = arrowPlacement(axis, placement)
  const baseProps = {
    ...mergeProps(tooltipProps, overlayProps),
    // 触发器可能在整张可点的卡片里 (通知、私信、资源)。提示里的点击沿组件树冒泡, 不拦下会触发跳转
    onClick: (event: MouseEvent) => event.stopPropagation(),
    'data-slot': 'base',
    'data-open': 'true',
    'data-arrow': showArrow || undefined,
    'data-disabled': isDisabled || undefined,
    'data-placement': dataPlacement,
    className: slots.base
  }
  const body = (
    <div
      data-slot="content"
      data-open="true"
      data-arrow={showArrow || undefined}
      data-disabled={isDisabled || undefined}
      data-placement={dataPlacement}
      className={cn(slots.content, contentClassName)}
    >
      {children}
    </div>
  )

  if (disableAnimation) {
    return (
      <div ref={overlayRef} id={id} style={positionProps.style} {...baseProps}>
        {body}
      </div>
    )
  }
  return (
    <div ref={overlayRef} id={id} style={positionProps.style}>
      <div
        ref={motionRef}
        {...baseProps}
        style={{ transformOrigin: TRANSFORM_ORIGIN[placement] }}
        data-kun-motion="tooltip"
        data-exiting={!isOpen || undefined}
      >
        {body}
      </div>
    </div>
  )
}
