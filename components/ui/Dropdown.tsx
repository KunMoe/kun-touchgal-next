'use client'

import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useRef,
  useSyncExternalStore
} from 'react'
import {
  FocusScope,
  RouterProvider,
  mergeProps,
  useFocusRing,
  useFocusVisible,
  useHover,
  useMenu,
  useMenuItem,
  useMenuTrigger,
  useSubmenuTrigger
} from 'react-aria'
import {
  Item,
  useMenuTriggerState,
  useSubmenuTriggerState,
  useTreeState
} from 'react-stately'
import { useKunNextRouter } from '~/components/kun/KunRouterProvider'
import { cn } from '~/utils/cn'
import { KunOverlayTrigger } from './overlay/OverlayTrigger'
import { KunPositionedOverlay } from './overlay/PositionedOverlay'
import { v2Class, v2Slots } from './v2/engine'
import { v2Dropdown } from './v2/dropdown.gen'
import { v2Menu, v2MenuItem } from './v2/menu.gen'
import { v2Popover } from './v2/popover.gen'
import type { ComponentProps, ReactElement, ReactNode, RefObject } from 'react'
import type { AriaMenuOptions, PressEvent } from 'react-aria'
import type { Key, Node, RootMenuTriggerState, TreeState } from 'react-stately'
import type { KunTriggerAttributes } from './overlay/OverlayTrigger'

// v2 Dropdown 族 (@heroui/dropdown 2.3.23、@heroui/menu 2.2.22) 换成 react-aria 的 hook
// (useMenuTriggerState、useMenuTrigger、useTreeState、useMenu、useMenuItem、useSubmenuTriggerState、
// useSubmenuTrigger, 与 v2 用的是同一组, 版本更新) 加冻结的 v2 menu / dropdown / popover 表 (无后缀
// 口味: 这里自己写 v2 的 data-hover / data-focus 等属性, 调用点的 data-[hover=true]:… 照旧生效)。
// 调用点的写法不变: <Dropdown> 里放 <DropdownTrigger> 与 <DropdownMenu>, 菜单项是 react-stately 的
// 集合元素 (v2 的 DropdownItem 就是 Item), key 写在 JSX 的 key 上, 所以只能在客户端模块里用 (执法在
// __tests__/server-graph-heroui.test.ts)。
//
// 不用 react-aria-components 的 Menu / MenuTrigger / SubmenuTrigger: 它的菜单项是 div / a、状态属性是
// data-hovered, 集合要写 id; 挂在 MenuTrigger 下的 Popover 是模态的 (外部 inert、恒锁滚动、点外部
// 的第一下被吞掉), 子菜单的浮层在 document 捕获阶段拦掉 pointerdown, 点击不会穿透。这些都与浮层批
// 「行为以 v2 实测为准」相反。浮层与触发器用气泡共用的 KunPositionedOverlay / KunOverlayTrigger
// (components/ui/overlay/, 非模态, 点外面在按下时关、点击照样穿透), 根菜单与子菜单各一层。
//
// 照 v2 的几处:
// - 鼠标按压在抬起时切换开关 (不带焦点策略): 有已选项时聚焦已选项, 否则聚焦菜单本身; 键盘 Enter / Space /
//   ↓ 打开聚焦第一项、↑ 聚焦最后一项 (有已选项时一律聚焦已选项, react-aria 的 autoFocus 规则)。不用
//   3.54 useMenuTrigger 的「鼠标按下即打开」: 它在按下时调 open() 而不是 toggle(), 打开后再按一次
//   触发器就关不掉了 (RAC 靠模态浮层的遮罩来关)
// - 菜单包在 FocusScope contain restoreFocus 里 (v2 dropdown-menu.tsx 原样): Tab 既不关菜单也不移动
//   焦点; 关闭后焦点回到触发器。菜单项打开的 Modal 关闭后焦点也回到触发器, 靠的是同一份 react-aria
//   的 FocusScope 树: 菜单的焦点域卸载时把 Modal 记下的归还目标 (菜单项) 换成菜单自己的 (触发器)
// - isReadOnly 的项去掉全部事件处理 (v2 的 removeEvents), 悬停仍把焦点移到它上面
// - 带 href 的项经 react-aria 的 RouterProvider 走客户端跳转, navigate 与 v2 的 HeroUIProvider 相同
//   (next/navigation 的 push, 不带进度条)。RouterProvider 只包在打开的菜单外面, 不放全局: 全局的
//   会把 components/ui/Tabs.tsx 里链接标签的跳转也改走 router.push
//
// 与 v2 不同处 (浮层批的裁定):
// - 选中或点项之后 onOpenChange(false) 只调一次 (v2 两次), 而且在该项自己的 onPress 与菜单的
//   onAction / onSelectionChange 之后 (react-aria 3.54 在 click 上执行动作再关菜单)
// - 菜单项可以带子菜单 (submenu): → / Enter / Space 打开并聚焦第一项, ← / Esc 回到这一行; 宽屏还能
//   悬停 200ms 或按压打开, 窄屏按压切换 (两种模式见 useIsSideMode); 子菜单里选中后整棵菜单关闭;
//   子菜单开着时按在整棵菜单之外, 一次关掉整棵菜单 (点击照样穿透)。所在行打开期间不淡出、不缩放
//   (v2 的嵌套下拉把它当触发器, 会淡出), 只保留菜单项的高亮
// - 触发器是 div 时不再写无意义的 type="button" (不加 role, 与 v2 一样)
// - aria-label 只写在 role="menu" 的 ul 上, 不再在外层 div 上重复一份 (v2 两处都写): 没有 role 的
//   元素上的名字读屏不读, axe 判为禁用属性

// 只收调用点用到的属性, 其余 v2 属性写了编译不过
export interface KunDropdownItemProps {
  children: ReactNode
  textValue?: string
  className?: string
  color?: 'default' | 'secondary' | 'warning' | 'danger'
  startContent?: ReactNode
  endContent?: ReactNode
  isDisabled?: boolean
  isReadOnly?: boolean
  href?: string
  // 只在带 href 时有意义: useMenuItem 经 useLinkProps 把它们原样写到这一项的 <a> 上。带 _blank 的
  // 项不走上面的客户端跳转, 由浏览器在新标签打开 (react-aria 的 shouldClientNavigate 只认同源且
  // 没有 target 的链接); 两处都由 overlay/__tests__/racContract.test.ts 钉住
  target?: '_blank'
  rel?: string
  // 选中这一项: 鼠标、触屏、键盘 (Enter / Space) 与读屏的虚拟点击都走这里。交给 useMenuItem 的
  // onAction 而不是 usePress 的 onPress: 3.54 里键盘 Enter 在按下时就经 click 执行动作并关菜单,
  // 菜单项在抬起之前已经卸载, usePress 的 onPress 等不到; 不收事件参数 (调用点都不用)
  onPress?: () => void
  // 子菜单的内容: 一个 <DropdownMenu> 元素 (可以是包着它的组件, 组件里能用 hook)
  submenu?: ReactElement
}

// 运行时就是 react-stately 的 Item: 菜单从它的元素上收集 key、textValue 与上面这些属性, 它自己不渲染
export const DropdownItem = Item as unknown as (
  props: KunDropdownItemProps
) => ReactElement | null

// v2 (HeroUI 的 SharedSelection) 的形状: react-stately 交出来的是带 anchorKey / currentKey 的 Set。
// 菜单项的 key 来自 JSX 的 key, React 把它一律转成字符串, 所以这两个键是字符串
export type KunMenuSelection = Set<Key> & {
  anchorKey?: string | null
  currentKey?: string | null
}

type DropdownItemElement = ReactElement<KunDropdownItemProps>

export interface KunDropdownMenuProps {
  children: DropdownItemElement | DropdownItemElement[]
  'aria-label'?: string
  className?: string
  disabledKeys?: Iterable<Key>
  onAction?: (key: Key) => void
  selectionMode?: 'single'
  selectedKeys?: Iterable<Key>
  disallowEmptySelection?: boolean
  onSelectionChange?: (keys: KunMenuSelection) => void
}

export interface KunDropdownProps {
  // 第一个是 <DropdownTrigger>, 第二个是 <DropdownMenu>
  children: [ReactElement, ReactElement]
  isOpen?: boolean
  onOpenChange?: (isOpen: boolean) => void
  // 不写是 bottom (居中); bottom-start 是页头的「购买」(菜单左缘对齐按钮左缘)
  placement?: 'bottom-start' | 'bottom-end'
  // 只有头像菜单关掉 (v2 的 Dropdown 默认锁滚动)
  shouldBlockScroll?: boolean
  // 挂载即打开一次, 给懒加载的菜单用 (页头的「购买」: 占位按钮被按下之后, 这个 Dropdown 才随分块
  // 挂载、顶替掉占位按钮)。'first' 与键盘按开相同 (聚焦第一项), 'menu' 与鼠标按开相同 (聚焦菜单本身)
  openOnMount?: 'first' | 'menu'
}

interface DropdownContextValue {
  state: RootMenuTriggerState
  triggerRef: RefObject<HTMLElement | null>
  triggerProps: KunTriggerAttributes
  menuProps: AriaMenuOptions<unknown>
}

const DropdownContext = createContext<DropdownContextValue | null>(null)

interface SubmenuContextValue {
  menuProps: AriaMenuOptions<unknown>
  menuRef: RefObject<HTMLUListElement | null>
}

// 有值即当前 DropdownMenu 是子菜单的内容
const SubmenuContext = createContext<SubmenuContextValue | null>(null)

const useDropdownContext = () => {
  const context = use(DropdownContext)
  if (!context) {
    throw new Error('DropdownTrigger / DropdownMenu 只能放在 Dropdown 里')
  }
  return context
}

// v2 的 dataAttr: 真为 "true", 否则不写这个属性
const dataAttr = (condition: boolean | undefined) =>
  condition ? 'true' : undefined

const POPOVER_SLOTS = v2Slots(v2Popover, {})

// v2 的下拉把 dropdown 表的类名并进气泡的 content 槽位
const DROPDOWN_CLASS_NAMES = {
  base: POPOVER_SLOTS.base,
  content: cn(POPOVER_SLOTS.content, v2Class(v2Dropdown, {}))
}
// 子菜单不要 200px 的下限: v2 唯一的嵌套下拉 (NSFWSwitcher) 在自己的 Dropdown 上写了 min-w-0
const SUBMENU_CLASS_NAMES = {
  base: POPOVER_SLOTS.base,
  content: cn(DROPDOWN_CLASS_NAMES.content, 'min-w-0')
}

export const Dropdown = ({
  children,
  isOpen,
  onOpenChange,
  placement,
  shouldBlockScroll = true,
  openOnMount
}: KunDropdownProps) => {
  const [trigger, menu] = children
  const state = useMenuTriggerState({ isOpen, onOpenChange })
  const triggerRef = useRef<HTMLElement>(null)
  // 先把焦点交给触发器、再打开: 菜单的焦点域在挂载那一刻记下归还目标, 被顶替的占位按钮带走了焦点,
  // 顺序反过来的话菜单关闭后焦点落到 body
  const onMount = useEffectEvent(() => {
    if (openOnMount) {
      triggerRef.current?.focus()
      state.open(openOnMount === 'first' ? 'first' : null)
    }
  })
  useEffect(() => {
    onMount()
  }, [])
  const { menuTriggerProps, menuProps } = useMenuTrigger(
    { type: 'menu' },
    state,
    triggerRef
  )
  // 按压由 DropdownTrigger 自己接 (抬起时切换, 见文件头); 不阻止按压时的聚焦: v2 的触发器在按下时
  // 获得焦点, 关闭后焦点归还到它
  const {
    onPressStart: _onPressStart,
    onPress: _onPress,
    preventFocusOnPress: _preventFocusOnPress,
    ...triggerProps
  } = menuTriggerProps
  return (
    <DropdownContext
      value={{
        state,
        triggerRef,
        triggerProps,
        menuProps
      }}
    >
      {trigger}
      <KunPositionedOverlay
        state={state}
        triggerRef={triggerRef}
        placement={placement ?? 'bottom'}
        shouldBlockScroll={shouldBlockScroll}
        // 焦点的约束与归还归菜单外面那层 FocusScope (v2 dropdown-menu.tsx 原样)
        shouldContainFocus={false}
        // 包着菜单的对话框元素 (v2 的结构) 以触发器命名, 与菜单本身相同
        aria-labelledby={triggerProps.id}
        classNames={DROPDOWN_CLASS_NAMES}
      >
        {menu}
      </KunPositionedOverlay>
    </DropdownContext>
  )
}

export const DropdownTrigger = ({
  children
}: Pick<ComponentProps<typeof KunOverlayTrigger>, 'children'>) => {
  const { state, triggerRef, triggerProps } = useDropdownContext()
  return (
    <KunOverlayTrigger
      triggerRef={triggerRef}
      triggerProps={triggerProps}
      onPress={() => state.toggle()}
      className={POPOVER_SLOTS.trigger}
    >
      {children}
    </KunOverlayTrigger>
  )
}

export const DropdownMenu = (props: KunDropdownMenuProps) => {
  const submenu = use(SubmenuContext)
  if (submenu) {
    // 子菜单: 焦点域只用来登记成根菜单焦点域的子域 (它被传送到根浮层外面, 不登记的话根菜单的
    // contain 会把焦点拉回去); 焦点的约束与归还归根菜单
    return (
      <FocusScope>
        <MenuList
          {...props}
          ownerMenuProps={submenu.menuProps}
          listRef={submenu.menuRef}
        />
      </FocusScope>
    )
  }
  return <RootMenu {...props} />
}

const RootMenu = (props: KunDropdownMenuProps) => {
  const { state, menuProps } = useDropdownContext()
  const listRef = useRef<HTMLUListElement>(null)
  const router = useKunNextRouter()
  // 子菜单由指针打开时焦点还在根菜单里 (所在行或菜单本身), 浮层的 Esc 只认最上面一层 (子菜单), 根菜单
  // 收到 Esc 什么也不关。这里替它关掉最上面的子菜单, 焦点不动 (与焦点在子菜单里按 Esc 相同)。
  // react-aria 的键盘回调默认不再冒泡, 其余按键要放行 (外层的 Esc 关闭与 Tab 约束)
  const ownerMenuProps: AriaMenuOptions<unknown> = {
    ...menuProps,
    onKeyDown: (e) => {
      const top = state.expandedKeysStack.at(-1)
      if (e.key === 'Escape' && top != null) {
        state.closeSubmenu(top, state.expandedKeysStack.length - 1)
        return
      }
      e.continuePropagation()
    }
  }
  return (
    <RouterProvider navigate={router.push}>
      <FocusScope contain restoreFocus>
        <MenuList
          {...props}
          ownerMenuProps={ownerMenuProps}
          listRef={listRef}
        />
      </FocusScope>
    </RouterProvider>
  )
}

interface MenuListProps extends KunDropdownMenuProps {
  ownerMenuProps: AriaMenuOptions<unknown>
  listRef: RefObject<HTMLUListElement | null>
}

const MenuList = ({
  children,
  'aria-label': ariaLabel,
  className,
  disabledKeys,
  onAction,
  selectionMode,
  selectedKeys,
  disallowEmptySelection,
  onSelectionChange,
  ownerMenuProps,
  listRef
}: MenuListProps) => {
  const state = useTreeState<KunDropdownItemProps>({
    children: children as Parameters<
      typeof useTreeState<KunDropdownItemProps>
    >[0]['children'],
    disabledKeys,
    selectionMode,
    selectedKeys,
    disallowEmptySelection,
    onSelectionChange: onSelectionChange
      ? (keys) => onSelectionChange(keys as KunMenuSelection)
      : undefined
  })
  const { menuProps } = useMenu(
    { ...ownerMenuProps, 'aria-label': ariaLabel, onAction },
    state,
    listRef
  )
  const slots = v2Slots(v2Menu, {})
  return (
    <div data-slot="base" className={cn(slots.base, className)}>
      <ul data-slot="list" className={slots.list} {...menuProps} ref={listRef}>
        {[...state.collection].map((node) =>
          node.props.submenu ? (
            <SubmenuItem
              key={node.key}
              node={node}
              state={state}
              parentMenuRef={listRef}
            />
          ) : (
            <MenuItem key={node.key} node={node} state={state} />
          )
        )}
      </ul>
    </div>
  )
}

// v2 的 useIsMobile: 屏幕宽度不超过 700 时悬停态也算上按下 (触屏没有悬停)。菜单只在打开时渲染,
// 不会走到服务端
const isMobileScreen = () =>
  typeof window !== 'undefined' && window.screen.width <= 700

// v2 的 removeEvents: 只读的项不接任何事件
const withoutEvents = <T extends object>(props: T): T =>
  Object.fromEntries(
    Object.entries(props).filter(([name]) => !name.startsWith('on'))
  ) as T

interface MenuItemProps {
  node: Node<KunDropdownItemProps>
  state: TreeState<KunDropdownItemProps>
  // 子菜单的触发行: useSubmenuTrigger 给的属性与 ref
  submenuTriggerProps?: Omit<
    ReturnType<typeof useSubmenuTrigger>['submenuTriggerProps'],
    'isOpen'
  >
  itemRef?: RefObject<HTMLLIElement | null>
}

const MenuItem = ({
  node,
  state,
  submenuTriggerProps,
  itemRef
}: MenuItemProps) => {
  const {
    className,
    color,
    startContent,
    endContent,
    isDisabled: isDisabledProp,
    isReadOnly = false,
    href,
    onPress
  } = node.props
  const ownRef = useRef<HTMLLIElement & HTMLAnchorElement>(null)
  const ref = (itemRef ?? ownRef) as RefObject<
    HTMLLIElement & HTMLAnchorElement
  >
  const {
    menuItemProps,
    labelProps,
    isFocused,
    isSelected,
    isPressed,
    isDisabled
  } = useMenuItem(
    {
      key: node.key,
      isDisabled: state.disabledKeys.has(node.key) || isDisabledProp,
      onAction: onPress,
      ...submenuTriggerProps
    },
    state,
    ref
  )
  const { isFocusVisible, focusProps } = useFocusRing()
  const { isFocusVisible: isKeyboardModality } = useFocusVisible()
  const { hoverProps, isHovered } = useHover({
    isDisabled,
    // 只读的项去掉了 useMenuItem 的悬停处理, 这里补上 v2 的「悬停即聚焦」(键盘模式下不动焦点)
    onHoverStart: isReadOnly
      ? () => {
          if (!isKeyboardModality) {
            state.selectionManager.setFocused(true)
            state.selectionManager.setFocusedKey(node.key)
          }
        }
      : undefined
  })
  const isSelectable = state.selectionManager.selectionMode !== 'none'
  const slots = v2Slots(v2MenuItem, {
    color,
    isDisabled,
    disableAnimation: false,
    hasTitleTextChild: typeof node.rendered === 'string'
  })
  const Component = href ? 'a' : 'li'
  return (
    <Component
      ref={ref}
      {...mergeProps(
        isReadOnly ? {} : focusProps,
        isReadOnly ? withoutEvents(menuItemProps) : menuItemProps,
        hoverProps
      )}
      data-focus={dataAttr(isFocused)}
      data-selectable={dataAttr(isSelectable)}
      data-hover={dataAttr(
        isMobileScreen() ? isHovered || isPressed : isHovered
      )}
      data-disabled={dataAttr(isDisabled)}
      data-selected={dataAttr(isSelected)}
      data-pressed={dataAttr(isPressed)}
      data-focus-visible={dataAttr(isFocusVisible)}
      className={cn(slots.base, className)}
    >
      {startContent}
      <span {...labelProps} className={slots.title}>
        {node.rendered}
      </span>
      {isSelectable && (
        <span
          aria-hidden="true"
          data-disabled={dataAttr(isDisabled)}
          className={slots.selectedIcon}
        >
          <MenuSelectedIcon isSelected={isSelected} />
        </span>
      )}
      {endContent}
    </Component>
  )
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// v2 menu-selected-icon.tsx 原样 (勾的描边动画在 reduced-motion 下不做)
const MenuSelectedIcon = ({ isSelected }: { isSelected: boolean }) => (
  <svg
    aria-hidden="true"
    data-selected={isSelected}
    role="presentation"
    viewBox="0 0 17 18"
  >
    <polyline
      fill="none"
      points="1 9 7 14 15 4"
      stroke="currentColor"
      strokeDasharray={22}
      strokeDashoffset={isSelected ? 44 : 66}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.5}
      style={
        prefersReducedMotion()
          ? {}
          : { transition: 'stroke-dashoffset 200ms ease' }
      }
    />
  </svg>
)

interface SubmenuItemProps {
  node: Node<KunDropdownItemProps>
  state: TreeState<KunDropdownItemProps>
  parentMenuRef: RefObject<HTMLUListElement | null>
}

// 子菜单的两种模式, 以 sm 断点 (640px, 顶栏在这里从汉堡菜单换成桌面导航) 分开:
// - 宽屏: 放在所在行的一侧 (右侧放不下就翻到左侧); 悬停 200ms、按压、键盘都能打开, 再按一次所在行
//   不关 (react-aria 的行为)
// - 窄屏: 放在所在行的正下方、右缘对齐, 盖住下面两行 (v2 的嵌套下拉就是这样)。不接悬停打开: 指针经过
//   这一行去点下面两行时会被弹出的子菜单盖住, 被盖住的行又悬停不到、关不掉。按压是切换 (v2 如此):
//   没有悬停, 不切换的话触屏只能点外面、连整棵菜单一起关
// 悬停的接线取决于模式, 模式在子菜单打开之前就要定, 所以看媒体查询, 不看渲染出来的尺寸
const SIDE_MODE_QUERY = '(min-width: 640px)'

const subscribeSideMode = (onChange: () => void) => {
  const query = window.matchMedia(SIDE_MODE_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

// 菜单只在打开时渲染, 不进服务端的 HTML; 服务端快照只为不在服务端碰 window
const useIsSideMode = () =>
  useSyncExternalStore(
    subscribeSideMode,
    () => window.matchMedia(SIDE_MODE_QUERY).matches,
    () => false
  )

const SUBMENU_PLACEMENT = {
  side: { placement: 'right-start', offset: 8, crossOffset: -8 },
  // 贴着所在行 (offset 0): 隔着 7px 的缝, 指针走向子菜单时会先悬停到下一行, 焦点移过去, 子菜单随
  // 所在行失焦关掉
  below: { placement: 'bottom-end', offset: 0, crossOffset: 0 }
} as const

const SubmenuItem = ({ node, state, parentMenuRef }: SubmenuItemProps) => {
  const { state: rootState } = useDropdownContext()
  const submenuState = useSubmenuTriggerState(
    { triggerKey: node.key },
    rootState
  )
  const itemRef = useRef<HTMLLIElement>(null)
  const submenuRef = useRef<HTMLUListElement>(null)
  const { submenuTriggerProps, submenuProps } = useSubmenuTrigger(
    { node, parentMenuRef, submenuRef },
    submenuState,
    itemRef
  )
  const isSideMode = useIsSideMode()
  const {
    isOpen: _isOpen,
    onHoverChange,
    onPress,
    ...commonTriggerProps
  } = submenuTriggerProps
  // react-aria 的按压打开只认鼠标与触屏: 笔在两种模式下都要能按开 (平板宽度在 640 以上, 不悬停的笔
  // 不然打不开这一行)。键盘与读屏的虚拟点击在按下时就由 react-aria 打开 (onPressStart), 不经这里
  const itemTriggerProps = isSideMode
    ? {
        ...commonTriggerProps,
        onHoverChange,
        // 笔与触屏相同: 关着就打开, 开着保持
        onPress: (e: PressEvent) =>
          e.pointerType === 'pen' ? submenuState.open() : onPress?.(e)
      }
    : {
        ...commonTriggerProps,
        onPress: (e: PressEvent) => {
          if (e.pointerType !== 'keyboard' && e.pointerType !== 'virtual') {
            submenuState.toggle()
          }
        }
      }
  // 跨过 640px (转屏、拖窗口) 时关掉开着的子菜单, 不让它留在另一种模式的位置与接线里
  const { isOpen: isSubmenuOpen, close: closeSubmenu } = submenuState
  useEffect(() => {
    if (!isSubmenuOpen) {
      return
    }
    const query = window.matchMedia(SIDE_MODE_QUERY)
    query.addEventListener('change', closeSubmenu)
    return () => query.removeEventListener('change', closeSubmenu)
  }, [isSubmenuOpen, closeSubmenu])
  const placement = SUBMENU_PLACEMENT[isSideMode ? 'side' : 'below']
  return (
    <>
      <MenuItem
        node={node}
        state={state}
        submenuTriggerProps={itemTriggerProps}
        itemRef={itemRef}
      />
      <KunPositionedOverlay
        isSubmenu
        state={submenuState}
        triggerRef={itemRef}
        placement={placement.placement}
        offset={placement.offset}
        crossOffset={placement.crossOffset}
        // 悬停与按压打开时焦点留在所在行 (react-aria 的规则), 浮层不把它拿走; 键盘打开时子菜单自己
        // 聚焦第一项
        autoFocus={false}
        shouldContainFocus={false}
        // 点外面的判据用默认的「不在所在行里」: react-aria 给的是「不是所在行这个元素」, 按在行里的
        // 文字上会在按下时关掉子菜单、抬起时又被按压打开 (宽屏闪一下, 窄屏的切换失效)
        aria-labelledby={submenuTriggerProps.id}
        classNames={SUBMENU_CLASS_NAMES}
      >
        <SubmenuContext
          value={{ menuProps: submenuProps, menuRef: submenuRef }}
        >
          {node.props.submenu}
        </SubmenuContext>
      </KunPositionedOverlay>
    </>
  )
}
