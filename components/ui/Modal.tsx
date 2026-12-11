'use client'

import {
  createContext,
  use,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import {
  DismissButton,
  Overlay,
  mergeProps,
  useButton,
  useDialog,
  useFocusRing,
  useModalOverlay
} from 'react-aria'
import { useOverlayTriggerState } from 'react-stately'
import { cn } from '~/utils/cn'
import { CloseIcon } from './icons'
import { v2Slots } from './v2/engine'
import { v2ModalRac } from './v2/modal.gen'
import type { KeyboardEvent, ReactNode } from 'react'
import type { OverlayTriggerState } from 'react-stately'
import type { V2ModalSlot } from './v2/modal.gen'

// v2 的 Modal 族 (use-modal.ts / modal-content.tsx) 换成 react-aria 的 hook + 冻结的 v2 类名表, 标记照 v2:
// portal 到 body 的 div[tabindex=-1] > 遮罩 + 全屏的包装层 (data-slot="wrapper") > section 对话框 >
// 视觉隐藏的关闭钮、关闭钮、内容、视觉隐藏的关闭钮。关闭钮排在最前, 是 Tab 的第一站, 读屏名用中文。
// 不用 RAC 的 ModalOverlay / Modal / Dialog: 元素层次、默认类名与关闭钮的有无都与 v2 不同。
// 行为来自 useModalOverlay, 与顶栏菜单是同一份 react-aria (两份会各记一套滚动锁, 见任务文件的 pass2 D):
// <html> 上的滚动锁在开始关闭时放开; 弹窗以外的内容设 inert (登记了 data-react-aria-top-layer 的 toast、
// 灯箱、提示除外); Esc 与点外部只关最上层的浮层, 点外部在指针抬起 (click) 时关 (v2 是按下时, 有意差别:
// 与气泡等共用 react-aria 的最上层栈); 焦点圈在对话框里, 关上之后还给打开前的元素。
// 进出场是 styles/overlay.css 的关键帧, 退场放完才卸载; 浮层从不在服务端渲染 (Overlay 在服务端与水合
// 那一遍返回 null)。
// 关着时 <Modal> 不渲染任何子节点 (照 v2): 写在 <Modal> 与 <ModalContent> 之间的组件随弹窗关闭卸载,
// 退场期间渲染的是关闭前最后一次的子树, 调用点靠这两点 (见 KunModalRoot)。
// 只收调用点用到的属性: 尺寸没有 xs / sm / 4xl / full (xs 只给抽屉), placement 只有 center / top 与不写时的
// auto; defaultOpen、backdrop、radius、shadow、classNames、motionProps、portalContainer、closeButton、
// Modal 上的 className、ModalHeader 等的 as 都没有调用点, 写了编译不过
type ModalSize = 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '5xl'

interface KunModalRootProps {
  isOpen?: boolean
  onClose?: () => void
  onOpenChange?: (isOpen: boolean) => void
  size?: ModalSize | 'xs'
  placement?: 'center' | 'top'
  scrollBehavior?: 'normal' | 'inside' | 'outside'
  isDismissable?: boolean
  isKeyboardDismissDisabled?: boolean
  hideCloseButton?: boolean
  children: ReactNode
  // 下面两个只给抽屉 (Drawer.tsx): 包装层用哪组进出场, 并进对话框的抽屉类名
  motion: 'modal' | 'drawer-left'
  baseClassName?: string
}

export type ModalProps = Omit<
  KunModalRootProps,
  'size' | 'motion' | 'baseClassName'
> & { size?: ModalSize }

interface ModalContextValue {
  state: OverlayTriggerState
  // ModalContent 挂着期间 (含退场) 向根登记, 返回撤销登记的函数
  registerContent: () => () => void
  slots: Readonly<Record<V2ModalSlot, string>>
  isDismissable: boolean
  isKeyboardDismissDisabled: boolean
  hideCloseButton: boolean
  placement?: 'center' | 'top'
  motion: KunModalRootProps['motion']
  baseClassName?: string
}

const ModalContext = createContext<ModalContextValue | null>(null)

const useModalContext = () => {
  const context = use(ModalContext)
  if (!context) {
    throw new Error('ModalContent 要写在 <Modal> 或 <Drawer> 里')
  }
  return context
}

// 页眉 / 正文 / 页脚要的类名与 id
interface ModalPartsValue {
  slots: Readonly<Record<V2ModalSlot, string>>
  headerId: string
  bodyId: string
}

const ModalPartsContext = createContext<ModalPartsValue | null>(null)

const useModalParts = () => {
  const parts = use(ModalPartsContext)
  if (!parts) {
    throw new Error(
      'ModalHeader / ModalBody / ModalFooter 要写在 <ModalContent> 里'
    )
  }
  return parts
}

export const KunModalRoot = ({
  isOpen,
  onClose,
  onOpenChange,
  size,
  placement,
  scrollBehavior,
  isDismissable = true,
  isKeyboardDismissDisabled = false,
  hideCloseButton = false,
  motion,
  baseClassName,
  children
}: KunModalRootProps) => {
  // 照 v2: 关的时候先 onOpenChange(false), 再 onClose()
  const state = useOverlayTriggerState({
    isOpen,
    onOpenChange: (open) => {
      onOpenChange?.(open)
      if (!open) {
        onClose?.()
      }
    }
  })
  const slots = v2Slots(v2ModalRac, { size, placement, scrollBehavior })

  // v2 的 Modal 关着时不渲染任何子节点 (AnimatePresence 里是 isOpen ? overlay : null), 调用点靠这一点:
  // 写在 <Modal> 与 <ModalContent> 之间的组件 (自带表单的对话框) 随弹窗关闭卸载, 每次打开重新取初值,
  // 关着时它要的数据可以还没有。所以「挂着」管的是整棵子树: 关上之后等里面的 ModalContent 放完退场、
  // 撤掉登记再卸载 (v2 是 AnimatePresence 等它登记的退场), 里面没有挂着的 ModalContent 就立刻卸载
  const [isMounted, setIsMounted] = useState(state.isOpen)
  if (state.isOpen && !isMounted) {
    setIsMounted(true)
  }
  const isOpenRef = useRef(state.isOpen)
  const contentCount = useRef(0)
  const registerContent = useCallback(() => {
    contentCount.current += 1
    return () => {
      contentCount.current -= 1
      if (contentCount.current === 0 && !isOpenRef.current) {
        setIsMounted(false)
      }
    }
  }, [])
  useLayoutEffect(() => {
    isOpenRef.current = state.isOpen
    if (!state.isOpen && contentCount.current === 0) {
      setIsMounted(false)
    }
  }, [state.isOpen])

  // 退场期间渲染的是关闭前最后一次的子树, 不是父组件关闭之后交来的那份: v2 的 AnimatePresence 留着移除
  // 之前的 element, 退场中的内容不随父组件重渲染。调用点靠这一点: 在关闭的同一次更新里清掉弹窗用的数据
  // (isOpen={!!target}、onClose 里 setTarget(null)), 退场动画里拿着空数据重渲染会报错或闪一下空内容
  const [openChildren, setOpenChildren] = useState(children)
  if (state.isOpen && openChildren !== children) {
    setOpenChildren(children)
  }
  const shownChildren = state.isOpen ? children : openChildren

  return (
    <ModalContext
      value={{
        state,
        registerContent,
        slots,
        isDismissable,
        isKeyboardDismissDisabled,
        hideCloseButton,
        placement,
        motion,
        baseClassName
      }}
    >
      {isMounted ? shownChildren : null}
    </ModalContext>
  )
}

export const Modal = (props: ModalProps) => (
  <KunModalRoot {...props} motion="modal" />
)

interface ModalContentProps {
  children: ReactNode | ((onClose: () => void) => ReactNode)
  className?: string
  'aria-label'?: string
}

// 关上之后要等退场动画放完才卸载 (v2 是 AnimatePresence), 所以「挂着」与「开着」是两个状态
export const ModalContent = (props: ModalContentProps) => {
  const { state, registerContent } = useModalContext()
  const [isMounted, setIsMounted] = useState(state.isOpen)
  if (state.isOpen && !isMounted) {
    setIsMounted(true)
  }
  const onExited = useCallback(() => setIsMounted(false), [])
  // 根等最后一个登记撤掉才卸载 <Modal> 的子树: 退场放完 (isMounted 变假) 或自己被卸载时撤
  useLayoutEffect(
    () => (isMounted ? registerContent() : undefined),
    [isMounted, registerContent]
  )
  if (!isMounted) {
    return null
  }
  return (
    <Overlay isExiting={!state.isOpen}>
      <ModalDialog {...props} onExited={onExited} />
    </Overlay>
  )
}

// 输入法选字时按 Tab (确认候选) 不让焦点圈子接手, 照 v2
const stopComposingTab = (event: KeyboardEvent) => {
  if (event.key === 'Tab' && event.nativeEvent.isComposing) {
    event.stopPropagation()
    event.preventDefault()
  }
}

const ModalDialog = ({
  children,
  className,
  'aria-label': ariaLabel,
  onExited
}: ModalContentProps & { onExited: () => void }) => {
  const {
    state,
    slots,
    isDismissable,
    isKeyboardDismissDisabled,
    hideCloseButton,
    placement,
    motion,
    baseClassName
  } = useModalContext()
  const isExiting = !state.isOpen
  const sectionRef = useRef<HTMLElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const id = useId()
  const headerId = useId()
  const bodyId = useId()
  const { modalProps } = useModalOverlay(
    { isDismissable, isKeyboardDismissDisabled },
    state,
    sectionRef
  )
  const { dialogProps } = useDialog({ 'aria-label': ariaLabel }, sectionRef)

  // aria-labelledby / aria-describedby 照 v2 只在页眉 / 正文挂着时写。第一帧先当它们在 (useDialog 在
  // 开发环境检查第一帧的对话框有没有名字, 没有就报警告), 每次提交之后按 DOM 里有没有这两个 id 改正
  const [labels, setLabels] = useState({ header: true, body: true })
  useLayoutEffect(() => {
    const header = document.getElementById(headerId) !== null
    const body = document.getElementById(bodyId) !== null
    if (header !== labels.header || body !== labels.body) {
      setLabels({ header, body })
    }
  })

  // 只等遮罩与包装层自己的退场动画: 里面的东西 (比如一直在转的 Spinner) 放不完。
  // 退场途中又打开时, 换掉的退场动画会 reject, 弹窗留着
  useLayoutEffect(() => {
    if (!isExiting) {
      return
    }
    let isCurrent = true
    const runs = [backdropRef.current, wrapperRef.current].flatMap(
      (element) => element?.getAnimations() ?? []
    )
    void Promise.all(runs.map((run) => run.finished)).then(
      () => {
        if (isCurrent) {
          onExited()
        }
      },
      () => undefined
    )
    return () => {
      isCurrent = false
    }
  }, [isExiting, onExited])

  return (
    <ModalPartsContext value={{ slots, headerId, bodyId }}>
      <div tabIndex={-1}>
        <div
          ref={backdropRef}
          className={slots.backdrop}
          data-kun-motion="fade"
          data-exiting={isExiting || undefined}
        />
        <div
          ref={wrapperRef}
          className={slots.wrapper}
          data-slot="wrapper"
          data-kun-motion={motion}
          data-exiting={isExiting || undefined}
        >
          <section
            ref={sectionRef}
            role="dialog"
            {...mergeProps(modalProps, dialogProps, {
              onKeyDown: stopComposingTab
            })}
            id={id}
            className={cn(slots.base, baseClassName, className)}
            data-open={state.isOpen || undefined}
            data-dismissable={isDismissable || undefined}
            aria-modal="true"
            data-placement={placement ?? 'right'}
            aria-labelledby={labels.header ? headerId : undefined}
            aria-describedby={labels.body ? bodyId : undefined}
          >
            <DismissButton onDismiss={state.close} />
            {!hideCloseButton && (
              <ModalCloseButton
                className={slots.closeButton}
                onPress={state.close}
              />
            )}
            {typeof children === 'function' ? children(state.close) : children}
            <DismissButton onDismiss={state.close} />
          </section>
        </div>
      </div>
    </ModalPartsContext>
  )
}

const ModalCloseButton = ({
  className,
  onPress
}: {
  className: string
  onPress: () => void
}) => {
  const ref = useRef<HTMLButtonElement>(null)
  const { buttonProps } = useButton({ onPress, 'aria-label': '关闭' }, ref)
  const { isFocusVisible, focusProps } = useFocusRing()
  return (
    <button
      ref={ref}
      type="button"
      {...mergeProps(buttonProps, focusProps)}
      className={className}
      data-focus-visible={isFocusVisible || undefined}
    >
      <CloseIcon />
    </button>
  )
}

interface ModalPartProps {
  className?: string
  children?: ReactNode
}

export const ModalHeader = ({ className, children }: ModalPartProps) => {
  const { slots, headerId } = useModalParts()
  return (
    <header className={cn(slots.header, className)} id={headerId}>
      {children}
    </header>
  )
}

export const ModalBody = ({ className, children }: ModalPartProps) => {
  const { slots, bodyId } = useModalParts()
  return (
    <div className={cn(slots.body, className)} id={bodyId}>
      {children}
    </div>
  )
}

export const ModalFooter = ({ className, children }: ModalPartProps) => {
  const { slots } = useModalParts()
  return <footer className={cn(slots.footer, className)}>{children}</footer>
}
