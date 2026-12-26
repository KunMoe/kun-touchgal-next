'use client'

import { useRef } from 'react'
import {
  mergeProps,
  useFocusRing,
  useHover,
  useIsSSR,
  useTab,
  useTabList,
  useTabPanel
} from 'react-aria'
import { Item, useTabListState } from 'react-stately'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Tabs } from './v2/tabs.gen'
import { kunScrollWithin } from './scrollWithin'
import type { ReactElement, ReactNode, RefObject } from 'react'
import type { Key, Node, TabListState } from 'react-stately'
import type Link from 'next/link'
import type { V2TabsSlot } from './v2/tabs.gen'

// v2 Tabs (@heroui/tabs 2.2.20 的 use-tabs.ts / tabs.tsx / tab.tsx / tab-panel.tsx) 换成 react-aria 的
// hook (useTabListState、useTabList、useTab、useTabPanel、useFocusRing、useHover, 与 v2 用的是同一组,
// 版本更新) 加冻结的 v2 tabs 表 (无后缀口味: 这里自己写 v2 的 data-hover / data-selected 等属性)。
// 调用点的写法不变: <Tabs> 里放 <Tab key title>面板内容</Tab>, 子项由 react-stately 的集合按元素收集
// (v2 的 Tab 就是 react-stately 的 Item), 所以只能在客户端模块里用 (执法在
// __tests__/server-graph-heroui.test.ts)。
//
// 不用 react-aria-components 的 Tabs: 它的根元素把标签栏与面板包在一个 div 里, 而 v2 的面板是标签栏外层
// (base) 的兄弟元素。调用点的父元素有 space-y-* 时 (邮件预览), 间距是按兄弟元素算的, 包一层就变了;
// 它的 Tab 也只能渲染 div / a, v2 是 <button type="button">。
//
// 照 v2 的几处:
// - 选中指示 (cursor) 是选中标签里的一个静态 span, 换标签时直接出现在新标签里, 没有过渡: 本站给
//   @heroui/tabs 打的补丁 (C22) 早已去掉它的 framer-motion 共享布局动画。服务端的 HTML 里没有它, 水合
//   之后才渲染 (v2 的 useIsMounted)。与 v2 不同处: 在客户端挂载 (不是水合) 时第一帧就有, v2 要晚一帧
// - 面板是 base 之后的兄弟元素, 每个标签一个; 面板内容为假值时不渲染。destroyInactiveTabPanel 缺省为
//   真: 只渲染选中的面板; 为假时访问过的面板保活, 未选中的带 inert 与 data-inert (表里
//   data-[inert=true]:hidden 把它藏起来), 读屏属性只给选中的那个
// - 面板的类名并进「当前选中的标签」的 className (v2 tab-panel.tsx 原样如此): 详情页的 p-0 靠它去掉面板
//   的内边距
// - 选择发生在按压抬起时 (shouldSelectOnPressUp); 点击标签后把它滚进标签栏的可见区 (标签栏溢出时)
// - 标签是链接 (as={Link} + href) 时由 react-aria 按链接处理: 按压抬起与方向键直接导航, 不经
//   onSelectionChange, 选中状态仍由 selectedKey 决定。这里没有 react-aria 的 RouterProvider, 它退回
//   openLink (在链接上派发合成的点击), 由 next/link 做客户端跳转; v2 走 HeroUIProvider 的 navigate,
//   两条路结果相同
//
// 与 v2 不同处: aria-label 只给标签栏。v2 也把它写在外层 base 上, 那是没有 role 的 div, ARIA 不许给它
// 命名, 读屏也不读

// 标签本身: 有面板内容的普通标签, 或没有面板的链接标签 (用户主页的动态分栏)
type KunTabContent =
  | { as?: never; href?: never; children?: ReactNode }
  | { as: typeof Link; href: string; children?: never }

export type KunTabProps = KunTabContent & {
  title: ReactNode
  className?: string
}

// 运行时就是 react-stately 的 Item: Tabs 从它的元素上收集 key、title 与面板内容, 它自己不渲染。
// 类型换成只收上面这几个属性
export const Tab = Item as unknown as (
  props: KunTabProps
) => ReactElement | null

// 只收调用点用到的属性, 其余 v2 属性写了编译不过。外观属性只收用到的取值: 没用到的取值没在对照页上对过 v2
interface KunTabsProps {
  children: ReactElement<KunTabProps> | ReactElement<KunTabProps>[]
  'aria-label'?: string
  variant?: 'underlined'
  size?: 'lg'
  fullWidth?: boolean
  className?: string
  selectedKey?: Key
  defaultSelectedKey?: Key
  onSelectionChange?: (key: Key) => void
  destroyInactiveTabPanel?: boolean
}

type Slots = Record<V2TabsSlot, string>

// v2 的 dataAttr: 真为 "true", 否则不写这个属性
const dataAttr = (condition: boolean) => (condition ? 'true' : undefined)

export const Tabs = ({
  children,
  'aria-label': ariaLabel,
  variant,
  size,
  fullWidth,
  className,
  selectedKey,
  defaultSelectedKey,
  onSelectionChange,
  destroyInactiveTabPanel = true
}: KunTabsProps) => {
  const listRef = useRef<HTMLDivElement>(null)
  const state = useTabListState<KunTabProps>({
    children: children as Parameters<
      typeof useTabListState<KunTabProps>
    >[0]['children'],
    selectedKey,
    defaultSelectedKey,
    onSelectionChange
  })
  const { tabListProps } = useTabList(
    { 'aria-label': ariaLabel },
    state,
    listRef
  )
  const slots = v2Slots(v2Tabs, { variant, size, fullWidth })
  const showCursor = !useIsSSR()
  const items = [...state.collection]
  return (
    <>
      <div data-slot="base" className={cn(slots.base, className)}>
        <div
          ref={listRef}
          data-slot="tabList"
          className={slots.tabList}
          {...tabListProps}
        >
          {items.map((item) => (
            <KunTab
              key={item.key}
              item={item}
              state={state}
              listRef={listRef}
              slots={slots}
              showCursor={showCursor}
            />
          ))}
        </div>
      </div>
      {items.map((item) => (
        <KunTabPanel
          key={item.key}
          tabKey={item.key}
          state={state}
          slots={slots}
          destroyInactiveTabPanel={destroyInactiveTabPanel}
        />
      ))}
    </>
  )
}

interface KunTabItemProps {
  item: Node<KunTabProps>
  state: TabListState<KunTabProps>
  listRef: RefObject<HTMLDivElement | null>
  slots: Slots
  showCursor: boolean
}

const KunTab = ({
  item,
  state,
  listRef,
  slots,
  showCursor
}: KunTabItemProps) => {
  const ref = useRef<HTMLButtonElement & HTMLAnchorElement>(null)
  const tab = item.props as KunTabProps
  const { tabProps, isSelected, isPressed } = useTab(
    { key: item.key, shouldSelectOnPressUp: true },
    state,
    ref
  )
  // 没有面板内容的标签不指向面板 (v2 原样: 只看 null / undefined, 内容为 false 时照样指向)
  if (tab.children == null) {
    delete tabProps['aria-controls']
  }
  const { focusProps, isFocused, isFocusVisible } = useFocusRing()
  const { hoverProps, isHovered } = useHover({})
  const scrollIntoList = () => {
    if (ref.current && listRef.current) {
      kunScrollWithin(ref.current, listRef.current, 'end', 'if-needed')
    }
  }
  const elementProps = {
    ref,
    'data-focus': dataAttr(isFocused),
    'data-focus-visible': dataAttr(isFocusVisible),
    'data-hover': dataAttr(isHovered),
    'data-hover-unselected': dataAttr((isHovered || isPressed) && !isSelected),
    'data-pressed': dataAttr(isPressed),
    'data-selected': dataAttr(isSelected),
    'data-slot': 'tab',
    ...mergeProps(tabProps, focusProps, hoverProps, {
      onClick: scrollIntoList
    }),
    className: cn(slots.tab, tab.className),
    children: (
      <>
        {isSelected && showCursor ? (
          <span className={slots.cursor} data-slot="cursor" />
        ) : null}
        <div className={slots.tabContent} data-slot="tabContent">
          {item.rendered}
        </div>
      </>
    )
  }
  if (tab.as) {
    const LinkComponent = tab.as
    // 链接标签指向动态页 (用户主页的分栏): 不预取
    return <LinkComponent {...elementProps} href={tab.href} prefetch={false} />
  }
  return <button {...elementProps} type="button" />
}

interface KunTabPanelProps {
  tabKey: Key
  state: TabListState<KunTabProps>
  slots: Slots
  destroyInactiveTabPanel: boolean
}

const KunTabPanel = ({
  tabKey,
  state,
  slots,
  destroyInactiveTabPanel
}: KunTabPanelProps) => {
  const ref = useRef<HTMLDivElement>(null)
  const { tabPanelProps } = useTabPanel({ id: String(tabKey) }, state, ref)
  const { focusProps, isFocused, isFocusVisible } = useFocusRing()
  const selectedItem = state.selectedItem
  const content = (state.collection.getItem(tabKey)?.props as KunTabProps)
    .children
  const isSelected = tabKey === selectedItem?.key
  if (!content || (!isSelected && destroyInactiveTabPanel)) {
    return null
  }
  return (
    <div
      ref={ref}
      data-focus={isFocused}
      data-focus-visible={isFocusVisible}
      data-inert={isSelected ? undefined : 'true'}
      inert={!isSelected}
      {...(isSelected ? mergeProps(tabPanelProps, focusProps) : {})}
      className={cn(
        slots.panel,
        (selectedItem?.props as KunTabProps | undefined)?.className
      )}
      data-slot="panel"
    >
      {content}
    </div>
  )
}
