import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { OverlayTriggerStateContext, Popover } from 'react-aria-components'
import {
  mergeProps,
  mergeRefs,
  useDialog,
  useFocusRing,
  useInteractOutside,
  usePreventScroll
} from 'react-aria'
import { isKunImeKey } from '~/utils/kunKeyboard'
import { arrowPlacement, toAriaPlacement, transformOrigin } from './placement'
import type { KeyboardEvent, ReactNode, RefObject } from 'react'
import type { DialogAria, PlacementAxis } from 'react-aria'
import type { OverlayTriggerState } from 'react-stately'
import type { KunPlacement } from './placement'

// 气泡、下拉、选择框、自动完成共用的定位浮层 (只给 components/ui/ 里的这几个族用, 调用点不直接导入)。
// 照 HeroUI 2.8.1 的 usePopover / PopoverContent 的行为: 非模态 (外面不被 inert / aria-hidden);
// 指针在外面按下就关 (触摸在抬起后的 click 上关), 点击照常落到页面上; Esc 关; 关闭后焦点还给打开前
// 的元素; 焦点约束与滚动锁可选; 末尾有视觉隐藏的「取消」按钮。
// 外壳是 react-aria-components 的 Popover (isNonModal), 它给了: 传送门、定位与翻转、页面滚动即关、
// 失焦即关、Esc 只关最上面一层、焦点范围与归还、末尾的「取消」按钮、等 CSS 动画跑完才卸载、登记进
// react-aria 自己的浮层栈 (弹窗据此判断谁在最上面), 以及在已打开的模态弹窗里打开时把自己登记为可见
// (keepVisible, 不被那个弹窗 inert)。它的非模态形态不处理点外面: 那一段在下面自己做, 不经它的
// useOverlay —— 那条路在自己是最上层时会 stopPropagation 掉外面的按下与点击, 点击就穿不过去了。
// 开关状态与触发器由各族从自己的 hook 拿到后传进来 (气泡 useOverlayTrigger、下拉 useMenuTrigger、
// 选择框 useSelectState、自动完成 useComboBoxState), 不经 RAC 的上下文。
// 不写 'use client': 只被同样是客户端的 components/ui 模块导入
export interface KunPositionedOverlayProps {
  // RAC 在 Esc、失焦、页面滚动时调它的 close
  state: OverlayTriggerState
  // 定位的锚点; 不给 shouldCloseOnInteractOutside 时, 按在它上面不算外面 (交给它自己的切换)
  triggerRef: RefObject<Element | null>
  // 定位的那个元素 (组合框要它判断失焦是不是进了浮层)
  popoverRef?: RefObject<HTMLElement | null>
  // 量最大高度时用的滚动元素 (菜单的 ul); 不给就是定位的那个元素
  scrollRef?: RefObject<Element | null>
  placement: KunPlacement
  // 以下默认值都是 v2 usePopover 的
  offset?: number
  crossOffset?: number
  containerPadding?: number
  shouldFlip?: boolean
  // 箭头是表里 base 槽位的 before: 伪元素, 这里只写 data-arrow; v2 的气泡不为箭头加大 offset
  showArrow?: boolean
  shouldBlockScroll?: boolean
  // 点外面与失焦共用的判据 (收到的是按下的目标 / 拿到焦点的元素); 不给时与 v2 相同: 不在锚点里就关
  shouldCloseOnInteractOutside?: (element: Element) => boolean
  isKeyboardDismissDisabled?: boolean
  // 打开时焦点不在浮层里就移到对话框元素上; 焦点要留在输入框里的组合框传 false
  autoFocus?: boolean
  // Tab 关在浮层里 (气泡); 选择框、组合框不关, 下拉在菜单外面自己套 FocusScope
  shouldContainFocus?: boolean
  // 子菜单: 渲染在外层浮层的 children 里, 放进外层浮层的容器, 外层把它算作「里面」。自己只管按在
  // 外层里面的点 (按判据关掉自己); 按在整棵菜单外面时由最外层一次关掉 (子菜单随它卸载)
  isSubmenu?: boolean
  // 对话框元素的 id, 触发器的 aria-controls 指向它
  id?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  // 两层的最终类名由各族从自己的表里取好再传进来, 这里不认表
  classNames: { base: string; content: string }
  children: ReactNode | ((titleProps: DialogAria['titleProps']) => ReactNode)
}

// 本模块的浮层按打开的先后入栈, 点外面只关最上面一层 (react-aria 自己那份栈不导出)
const openStack: object[] = []

// 外层浮层的容器 (RAC 包在浮层元素外面的那层 display: contents), 给子菜单放进去
const GroupContext = createContext<{ readonly current: Element | null } | null>(
  null
)

export const KunPositionedOverlay = ({
  state,
  triggerRef,
  popoverRef: externalPopoverRef,
  scrollRef,
  placement,
  offset = 7,
  crossOffset = 0,
  containerPadding = 12,
  shouldFlip = true,
  showArrow = false,
  shouldBlockScroll = false,
  shouldCloseOnInteractOutside,
  isKeyboardDismissDisabled,
  autoFocus = true,
  shouldContainFocus = true,
  isSubmenu = false,
  id,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledby,
  classNames,
  children
}: KunPositionedOverlayProps) => {
  const popoverRef = useRef<HTMLElement>(null)
  // 交给 RAC 的 ref 每次渲染必须是同一个: RAC 按传入 ref 的身份重建它的对象 ref, react-aria 的定位又按
  // 那个对象 ref 的身份重新订阅尺寸观察者, 新观察者的首次回调会重算一次位置。每次渲染现拼一个的话, 浮层
  // 开着时每重渲染一次就重新定位一次: 这时触发器已缩到 0.97 (aria-expanded), 打开子菜单时父菜单会跳 1px
  const mergedPopoverRef = useMemo(
    () => mergeRefs(popoverRef, externalPopoverRef),
    [externalPopoverRef]
  )
  const parentGroup = useContext(GroupContext)
  const [token] = useState(() => ({}))
  const isOpen = state.isOpen
  // 子菜单不入栈: 整棵菜单外面的点归最外层
  const isStacked = isOpen && !isSubmenu
  // 退场期间渲染的是关闭前最后一次的内容, 不是父组件关闭之后交来的那份 (照 v2 的 AnimatePresence, 与
  // Modal.tsx 的根相同): 选一项即关的菜单、提交即清空的气泡表单, 退场动画里不跟着变。children 可以是
  // 函数, 存取都包一层 (否则被 useState 当成初始化函数 / 更新函数调用)
  const [openChildren, setOpenChildren] = useState(() => children)
  if (isOpen && openChildren !== children) {
    setOpenChildren(() => children)
  }
  const shownChildren = isOpen ? children : openChildren

  // 与重建的顶栏菜单 (NavbarClient.tsx)、弹窗用同一个 react-aria 的滚动锁 (同一个计数): 打开的
  // 那一帧上锁, 开始关闭时 (isOpen 变 false, 退场动画还在播) 就放开
  usePreventScroll({ isDisabled: !(shouldBlockScroll && isOpen) })

  useLayoutEffect(() => {
    if (!isStacked) {
      return
    }
    openStack.push(token)
    return () => {
      openStack.splice(openStack.indexOf(token), 1)
    }
  }, [isStacked, token])

  const isOutsideTrigger = (element: Element) =>
    !triggerRef.current?.contains(element)
  const shouldClose = shouldCloseOnInteractOutside ?? isOutsideTrigger

  // RAC 把浮层元素包在一层 display: contents 的容器里; 以它为「里面」, 放进来的子菜单不算外面
  const groupRef = useMemo(
    () => ({
      get current() {
        return popoverRef.current?.parentElement ?? null
      }
    }),
    []
  )
  const pointerType = useRef('')
  const closeIfOutside = (event: PointerEvent) => {
    const target = event.target as Element
    if (isSubmenu) {
      if (parentGroup?.current?.contains(target) && shouldClose(target)) {
        state.close()
      }
      return
    }
    if (
      openStack.at(-1) === token &&
      // 之后打开的模态弹窗把这一层 inert 掉了: 点外面归那个弹窗处理
      !groupRef.current?.closest('[inert], [aria-hidden="true"]') &&
      shouldClose(target)
    ) {
      state.close()
    }
  }
  // 只在打开期间挂监听: 打开于模态弹窗里时, 这一份排在弹窗的监听之后, 弹窗记下的最上层仍是这个浮层,
  // 外面按一下只关浮层 (react-aria 的 useOverlay 只在按下时它自己是最上层才在点击时关)
  useInteractOutside({
    ref: groupRef,
    isDisabled: !isOpen,
    onInteractOutsideStart: (event) => {
      pointerType.current = event.pointerType
      if (event.pointerType !== 'touch') {
        closeIfOutside(event)
      }
    },
    onInteractOutside: (event) => {
      if (pointerType.current === 'touch') {
        closeIfOutside(event)
      }
    }
  })

  return (
    <OverlayTriggerStateContext.Provider value={state}>
      <Popover
        ref={mergedPopoverRef}
        data-kun-overlay=""
        isNonModal
        triggerRef={triggerRef}
        scrollRef={scrollRef}
        UNSTABLE_portalContainer={
          isSubmenu ? (parentGroup?.current ?? undefined) : undefined
        }
        placement={toAriaPlacement(placement)}
        offset={offset}
        crossOffset={crossOffset}
        containerPadding={containerPadding}
        shouldFlip={shouldFlip}
        shouldCloseOnInteractOutside={shouldClose}
        isKeyboardDismissDisabled={isKeyboardDismissDisabled}
        // RAC 把量好的锚点宽度写在这个元素的 --trigger-width 上, 里面的 base 继承得到: 要与锚点同宽的
        // 族 (选择框、自动完成) 经 classNames.base 把 base 的宽度设成这个变量, 这一层随 base 收缩
        style={({ placement: axis }) => ({
          transformOrigin: transformOrigin(axis, placement)
        })}
      >
        {({ placement: axis }) => {
          const dialogProps = {
            axis,
            placement,
            showArrow,
            autoFocus,
            id,
            'aria-label': ariaLabel,
            'aria-labelledby': ariaLabelledby,
            classNames,
            children: shownChildren
          }
          return (
            <GroupContext.Provider value={groupRef}>
              {shouldContainFocus ? (
                <ContainedDialog {...dialogProps} />
              ) : (
                <LooseDialog {...dialogProps} />
              )}
            </GroupContext.Provider>
          )
        }}
      </Popover>
    </OverlayTriggerStateContext.Provider>
  )
}

type DialogLayerProps = Pick<
  KunPositionedOverlayProps,
  | 'placement'
  | 'showArrow'
  | 'autoFocus'
  | 'id'
  | 'aria-label'
  | 'aria-labelledby'
  | 'classNames'
  | 'children'
> & { axis: PlacementAxis | null }

// useDialog: 打开时焦点不在里面就移到对话框元素上, 并让外层 Overlay 的 FocusScope 把 Tab 关在里面
// (它要在 Popover 里面调用)。不要焦点时给它一个不挂到元素上的 ref (v2 的 disableDialogFocus 同法)
const ContainedDialog = (props: DialogLayerProps) => {
  const dialogRef = useRef<HTMLDivElement>(null)
  const detachedRef = useRef<HTMLDivElement>(null)
  const { dialogProps, titleProps } = useDialog(
    {
      id: props.id,
      'aria-label': props['aria-label'],
      'aria-labelledby': props['aria-labelledby']
    },
    props.autoFocus ? dialogRef : detachedRef
  )
  return (
    <DialogLayer
      {...props}
      dialogRef={dialogRef}
      dialogProps={dialogProps}
      titleProps={titleProps}
    />
  )
}

// 不约束焦点: 不经 useDialog (它一定会打开约束), 对话框的属性照它的样子自己写。Tab 出去时外层
// FocusScope 的 restoreFocus 把焦点交给锚点前后的元素, 随即失焦关闭 (v2 的选择框如此)
const LooseDialog = (props: DialogLayerProps) => {
  const dialogRef = useRef<HTMLDivElement>(null)
  const { autoFocus } = props
  // 子组件 (列表框) 的自动聚焦先于这里跑; 焦点已在里面就不动
  useEffect(() => {
    const dialog = dialogRef.current
    if (autoFocus && dialog && !dialog.contains(document.activeElement)) {
      dialog.focus()
    }
  }, [autoFocus])
  const dialogProps: DialogAria['dialogProps'] = {
    role: 'dialog',
    tabIndex: -1,
    id: props.id,
    'aria-label': props['aria-label'],
    'aria-labelledby': props['aria-labelledby']
  }
  return (
    <DialogLayer
      {...props}
      dialogRef={dialogRef}
      dialogProps={dialogProps}
      titleProps={{}}
    />
  )
}

// v2 在浮层里一律套一层对话框 (base) 再套内容 (content), 菜单、列表框也不例外; data-* 照 v2 写,
// 表里的箭头、焦点环类名读它们
const DialogLayer = ({
  axis,
  placement,
  showArrow,
  classNames,
  children,
  dialogRef,
  dialogProps,
  titleProps
}: DialogLayerProps & {
  dialogRef: RefObject<HTMLDivElement | null>
  dialogProps: DialogAria['dialogProps']
  titleProps: DialogAria['titleProps']
}) => {
  const { focusProps, isFocused, isFocusVisible } = useFocusRing()
  const dataPlacement = arrowPlacement(axis, placement)
  // 输入法正在处理的 Esc (Safari 上 isComposing 已复位、只剩 keyCode 229) 不交给外层的 Esc 关闭
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && isKunImeKey(event)) {
      event.stopPropagation()
    }
  }

  return (
    <div
      {...mergeProps(dialogProps, focusProps, { onKeyDown })}
      ref={dialogRef}
      data-slot="base"
      data-open="true"
      data-focus={isFocused || undefined}
      data-focus-visible={isFocusVisible || undefined}
      data-arrow={showArrow || undefined}
      data-placement={dataPlacement}
      className={classNames.base}
      // v2 同样行内写死: 对话框元素自己拿到焦点时不画默认轮廓
      style={{ outline: 'none' }}
    >
      <div
        data-slot="content"
        data-open="true"
        data-arrow={showArrow || undefined}
        data-placement={dataPlacement}
        className={classNames.content}
      >
        {typeof children === 'function' ? children(titleProps) : children}
      </div>
    </div>
  )
}
