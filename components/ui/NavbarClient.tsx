'use client'

import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from 'react'
import {
  mergeProps,
  Overlay,
  useButton,
  useFocusRing,
  useHover,
  usePreventScroll
} from 'react-aria'
import { ariaHideOutside } from 'react-aria/private/overlays/ariaHideOutside'
import { cn } from '~/utils/cn'
import { kunPrefersReducedMotion } from '~/utils/kunMotion'
import { v2Slots } from './v2/engine'
import { v2Navbar } from './v2/navbar.gen'

// Navbar.tsx 里共用「菜单开没开」的三个: 根、菜单、开关。照 v2 (use-navbar.ts / navbar-menu.tsx /
// navbar-menu-toggle.tsx) 的行为逐条搬过来, 动效不用 framer-motion, 改成 CSS 过渡 (见 NavbarMenuList)。
// 键盘与读屏这一块不照 v2 (它不移动焦点、不隔离背景、Esc 关不掉), 是 APG 的导航展开模式: 开关带
// aria-expanded / aria-controls; 打开时焦点到第一项, 顶栏以外的页面内容设 inert, 顶栏照常可用;
// 焦点在顶栏或菜单里按 Esc 关闭, 关闭时焦点还给开关

interface NavbarState {
  isMenuOpen: boolean
  setMenuOpen: (isOpen: boolean) => void
  closeOnEscape: (event: KeyboardEvent<HTMLElement>) => void
  menuId: string
  navRef: RefObject<HTMLElement | null>
  toggleRef: RefObject<HTMLButtonElement | null>
}

const NavbarContext = createContext<NavbarState | null>(null)

const useNavbarState = () => {
  const state = useContext(NavbarContext)
  if (!state) {
    throw new Error('NavbarMenu / NavbarMenuToggle 只能放在 Navbar 里')
  }
  return state
}

// v2 的 height 缺省 4rem, 写成行内变量; 菜单 portal 到 body 之后不在 nav 底下, 自己也要写一份
const NAVBAR_HEIGHT = { '--navbar-height': '4rem' } as CSSProperties

// toggle / toggleIcon / srOnly / menu 这几个槽位只随调用点没写的变体 (isBlurred 等) 变, 是常量
const SLOTS = v2Slots(v2Navbar, {})

interface NavbarProps {
  // 调用点只写 xl; 不写时是表的缺省 lg
  maxWidth?: 'xl'
  // 只做受控: 唯一的调用点 TopBar 要在换页时自己关菜单
  isMenuOpen: boolean
  onMenuOpenChange: (isOpen: boolean) => void
  classNames?: { wrapper?: string }
  children?: ReactNode
}

export const Navbar = ({
  maxWidth,
  isMenuOpen,
  onMenuOpenChange,
  classNames,
  children
}: NavbarProps) => {
  const navRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  const prevWidth = useRef(0)

  // 同 v2 的 useControlledState: 值没变就不通知
  const setMenuOpen = (isOpen: boolean) => {
    if (isOpen !== isMenuOpen) {
      onMenuOpenChange(isOpen)
    }
  }

  // nav 与菜单各挂一份。顶栏里打开的弹窗、气泡也 portal 到 body, 按键事件仍沿 React 树经过 nav:
  // 只认真的发生在自己 DOM 里的, 在它们里面按 Esc 不顺带关掉菜单。
  // nav 上挂在捕获阶段: 外面套着提示的按钮 (搜索、随机一部游戏、主题、消息) 被 react-aria 拦下了按键的冒泡
  const closeOnEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (
      event.key === 'Escape' &&
      event.currentTarget.contains(event.target as Node)
    ) {
      setMenuOpen(false)
    }
  }

  // v2 的 shouldBlockScroll 缺省为 true: 菜单开着时锁住页面滚动。只跟着开关走, 不等菜单的退场动画
  usePreventScroll({ isDisabled: !isMenuOpen })

  // 照抄 v2 的判据: nav 的宽度一变就关菜单 (从窄屏拉宽到 sm 以上时菜单不会留在那里);
  // 宽度只差了滚动条那一条 (锁滚动时滚动条没了) 不算
  const onNavResize = useEffectEvent((nav: HTMLElement) => {
    const width = nav.offsetWidth
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth
    if (width && width + scrollbarWidth === prevWidth.current) {
      return
    }
    if (width !== prevWidth.current) {
      prevWidth.current = width
      setMenuOpen(false)
    }
  })

  useEffect(() => {
    const nav = navRef.current
    if (!nav) {
      return
    }
    prevWidth.current = nav.offsetWidth
    const observer = new ResizeObserver(() => onNavResize(nav))
    observer.observe(nav)
    return () => observer.disconnect()
  }, [])

  const slots = v2Slots(v2Navbar, { maxWidth })
  return (
    <NavbarContext.Provider
      value={{
        isMenuOpen,
        setMenuOpen,
        closeOnEscape,
        menuId,
        navRef,
        toggleRef
      }}
    >
      <nav
        ref={navRef}
        className={slots.base}
        data-menu-open={isMenuOpen || undefined}
        style={NAVBAR_HEIGHT}
        onKeyDownCapture={closeOnEscape}
      >
        <header
          className={cn(slots.wrapper, classNames?.wrapper)}
          data-menu-open={isMenuOpen || undefined}
        >
          {children}
        </header>
      </nav>
    </NavbarContext.Provider>
  )
}

// 两道横线的图标是表里的纯 CSS (toggleIcon 的 before / after 跟着 data-open 转), 只要写对 data-open。
// 开没开由 aria-expanded 说 (v2 是 aria-pressed), 读屏文字因此固定不变, 不把状态念两遍。
// 菜单关着时不在 DOM 里, aria-controls 只在开着时写
export const NavbarMenuToggle = () => {
  const { isMenuOpen, setMenuOpen, menuId, toggleRef } = useNavbarState()
  const { buttonProps, isPressed } = useButton(
    {
      'aria-expanded': isMenuOpen,
      'aria-controls': isMenuOpen ? menuId : undefined,
      onPress: () => setMenuOpen(!isMenuOpen)
    },
    toggleRef
  )
  const { focusProps, isFocusVisible } = useFocusRing()
  const { hoverProps, isHovered } = useHover({})
  return (
    <button
      ref={toggleRef}
      className={SLOTS.toggle}
      data-focus-visible={isFocusVisible || undefined}
      data-hover={isHovered || undefined}
      data-open={isMenuOpen || undefined}
      data-pressed={isPressed || undefined}
      {...mergeProps(buttonProps, focusProps, hoverProps)}
    >
      <span className={SLOTS.srOnly}>导航菜单</span>
      <span className={SLOTS.toggleIcon} />
    </button>
  )
}

interface NavbarMenuProps {
  className?: string
  children?: ReactNode
}

// 关上之后要等退场动画放完才卸载 (v2 是 AnimatePresence), 所以「挂着」与「开着」是两个状态。
// Overlay 照 v2: portal 到 body (nav 带 backdrop-filter, 会成为 fixed 后代的包含块)。不用它自带的
// FocusScope: 那一层等退场动画放完才还焦点, 还会接管出菜单的那一下 Tab (在第一项上按 Shift+Tab 时
// 开关前面没有可聚焦的元素, 焦点就丢到 body)。焦点的去向由 NavbarMenuList 自己管
export const NavbarMenu = ({ className, children }: NavbarMenuProps) => {
  const { isMenuOpen } = useNavbarState()
  const [isMounted, setIsMounted] = useState(isMenuOpen)
  if (isMenuOpen && !isMounted) {
    setIsMounted(true)
  }
  if (!isMounted) {
    return null
  }
  return (
    <Overlay disableFocusManagement>
      <NavbarMenuList
        isOpen={isMenuOpen}
        onExited={() => setIsMounted(false)}
        className={className}
      >
        {children}
      </NavbarMenuList>
    </Overlay>
  )
}

// v2 (framer-motion) 实际在动的是行内 height: calc(N vh - var(--navbar-height)) 里的 N: 展开 0 → 100,
// 收起 100 → 0。低于 4rem 的那一段算出来是负值、被夹成 0 高度, 所以展开时先停一下、收起时提前到底。
// 照搬这个形状就让 N 本身做过渡: 登记成 <number> 类型的自定义属性 (没登记的自定义属性只能突变)。
// 缓动: menuVariants 写的 easings 不是 framer-motion 认的键, 展开与收起都落到它的缺省
// ease: 'easeOut' = cubic-bezier(0, 0, 0.58, 1), 即 CSS 的 ease-out; 时长照写的 300ms / 250ms
const MENU_VH = '--kun-navbar-menu-vh'
const MENU_HEIGHT = `calc(var(${MENU_VH}) * 1vh - var(--navbar-height))`
const MENU_ENTER = `${MENU_VH} 300ms cubic-bezier(0, 0, 0.58, 1)`
const MENU_EXIT = `${MENU_VH} 250ms cubic-bezier(0, 0, 0.58, 1)`

let isMenuVhRegistered = false
const registerMenuVh = () => {
  if (isMenuVhRegistered) {
    return
  }
  isMenuVhRegistered = true
  try {
    CSS.registerProperty({
      name: MENU_VH,
      syntax: '<number>',
      inherits: false,
      initialValue: '0'
    })
  } catch {
    // 热更新重新求值这个模块时已经登记过。没有这个 API 的浏览器 (Firefox < 128、Safari < 16.4)
    // N 只能突变: 菜单照常开关, 只是没有动画
  }
}

interface NavbarMenuListProps extends NavbarMenuProps {
  isOpen: boolean
  onExited: () => void
}

const NavbarMenuList = ({
  isOpen,
  onExited,
  className,
  children
}: NavbarMenuListProps) => {
  const { closeOnEscape, menuId, navRef, toggleRef } = useNavbarState()
  const ref = useRef<HTMLUListElement>(null)

  // 焦点的去与回都写在 effect 的主体里, 不写在清理函数里: 清理跑在 React 改 DOM 的阶段, 那之后 React
  // 会把焦点放回提交之前的元素。preventScroll: 菜单刚挂上时高度是 0; 换页关菜单时不动新页面的滚动位置
  useLayoutEffect(() => {
    const menu = ref.current
    const nav = navRef.current
    if (!menu || !nav?.parentElement) {
      return
    }
    if (!isOpen) {
      // 焦点已经移到别处 (顶栏里的按钮) 就不抢; 在 body 上算丢了 (Safari 点按钮不聚焦按钮)
      const active = document.activeElement
      if (menu.contains(active) || active === document.body) {
        toggleRef.current?.focus({ preventScroll: true })
      }
      return
    }
    menu.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true })
    // 与 components/ui/Modal 同一个函数, 两边对同一个元素的隐藏一起计数, 叠着开关不会互相漏撤; toast
    // 登记了 top-layer, 自动放过。范围限在顶栏所在的容器 (根布局的页面外壳): portal 到 body 的东西
    // (顶栏里打开的弹窗、气泡, Next 的路由播报) 不归这里管
    return ariaHideOutside([nav, menu], {
      root: nav.parentElement,
      shouldUseInert: true
    })
  }, [isOpen, navRef, toggleRef])

  // 写在行内、不经 React 的 style: 刚挂上时要先落一次 N = 0 并让样式生效, 改成 100 才有过渡。
  // 开关途中再按一次, 新的过渡从当前的 N 接着走; 收起的过渡放完才卸载
  useLayoutEffect(() => {
    const menu = ref.current
    if (!menu) {
      return
    }
    if (!menu.style.height) {
      registerMenuVh()
      menu.style.setProperty(MENU_VH, '0')
      menu.style.height = MENU_HEIGHT
      menu.getBoundingClientRect()
    }
    // 减少动态效果: 不做过渡, 菜单直接出现与消失 (v2 不理会这个偏好)。没有过渡时下面的
    // getAnimations() 是空的, 收起当即卸载, 与没有 CSS.registerProperty 的浏览器走同一条路
    menu.style.transition = kunPrefersReducedMotion()
      ? 'none'
      : isOpen
        ? MENU_ENTER
        : MENU_EXIT
    menu.style.setProperty(MENU_VH, isOpen ? '100' : '0')
    if (isOpen) {
      return
    }
    let isCurrent = true
    void Promise.all(menu.getAnimations().map((run) => run.finished)).then(
      () => {
        if (isCurrent) {
          onExited()
        }
      },
      // 被再次打开打断的过渡会 reject, 菜单留着
      () => undefined
    )
    return () => {
      isCurrent = false
    }
  }, [isOpen])

  // data-open 照 v2 恒为 true: v2 退场期间渲染的是关之前那一份元素。
  // tabIndex -1: 点菜单的空白处时焦点留在菜单里, 接着按 Esc 仍关得掉
  return (
    <ul
      ref={ref}
      id={menuId}
      tabIndex={-1}
      className={cn(SLOTS.menu, className)}
      data-open="true"
      style={NAVBAR_HEIGHT}
      onKeyDown={closeOnEscape}
    >
      {children}
    </ul>
  )
}
