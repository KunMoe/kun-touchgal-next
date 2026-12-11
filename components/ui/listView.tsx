import { useRef } from 'react'
import {
  mergeProps,
  useFocusRing,
  useHover,
  useIsSSR,
  useListBox,
  useOption
} from 'react-aria'
import { Item } from 'react-stately'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Listbox, v2ListboxItem } from './v2/listbox.gen'
import type { ReactElement, ReactNode, RefObject } from 'react'
import type { AriaListBoxOptions } from 'react-aria'
import type { ListState, Node } from 'react-stately'

// Listbox、Select 与 Autocomplete 共用的列表: v2 Listbox (@heroui/listbox 2.3.22 的 use-listbox.ts /
// listbox.tsx / use-listbox-item.ts / listbox-item.tsx / listbox-selected-icon.tsx) 换成 react-aria 的
// useListBox / useOption 加冻结的 v2 listbox 表 (无后缀口味: 这里自己写 v2 的 data-hover / data-focus
// 等属性)。DOM 照 v2: base 的 div 包着 ul, 每项一个 li。不带 'use client': 只被这三个客户端模块渲染。
//
// 与 v2 不同处:
// - 列表的 ref 给 ul (v2 给外层 base 的 div)。react-aria 自动聚焦、方向键找项、把聚焦项滚进可见区都靠
//   这个 ref; v2 的 base 不能获得焦点, 空的必填多选用鼠标打开时焦点落不进列表、方向键无效 (清单 S1
//   记的 v2 怪行为, 浮层批的准绳是修掉)。给 ul 之后焦点进列表、方向键可用
// - 列表项超过 50 时 v2 改用虚拟滚动, 这里不做 (年份列表 2026 年是 50 项, 2027 年起 v2 会换成虚拟
//   滚动的另一种 DOM; 这里一直是普通列表)
// - 空列表的文字没有缺省值: Listbox 的两个调用点都到不了空列表 (提及列表空时自己渲染一个禁用项,
//   屏蔽标签的列表空时不渲染 Listbox), 只有 Autocomplete 传「没有结果」
// - base 上不再写 aria-label (v2 把它同时写在 base 与 ul 上; base 是没有角色的 div, ARIA 不许给它命名)

// 列表项上调用点能写的属性 (Listbox 的 ListboxItem 与 Select 由选项表生成的项共用)
export interface KunListItemProps {
  // 子项不是纯文字, 键盘逐字查找与 Select 触发器上的文字要靠它
  textValue: string
  className?: string
  classNames?: { base?: string }
  isDisabled?: boolean
  endContent?: ReactNode
  children: ReactNode
}

// 运行时就是 react-stately 的 Item: 列表从它的元素上收集 key、textValue 与内容, 它自己不渲染。
// 类型换成只收上面这几个属性
export const KunListItem = Item as unknown as (
  props: KunListItemProps
) => ReactElement | null

interface KunListViewProps<T> {
  state: ListState<T>
  // useListBox 的参数: Listbox 自己的属性, 或 useSelect / useComboBox 给出的 menuProps / listBoxProps
  options: AriaListBoxOptions<T>
  listRef: RefObject<HTMLUListElement | null>
  variant?: 'flat'
  classNames?: { base?: string; list?: string }
  // 只有 Autocomplete 传 (见文件头)
  emptyContent?: ReactNode
  // Autocomplete 的虚拟焦点: 聚焦项一律画成悬停的样子 (v2 同名属性)
  shouldHighlightOnFocus?: boolean
}

const dataAttr = (condition: boolean | undefined) =>
  condition ? 'true' : undefined

const LIST_SLOTS = v2Slots(v2Listbox, {})

// v2 的 useIsMobile: 水合之后按屏幕宽度 (不是视口宽度) 判断, 服务端与水合时一律不是
const MOBILE_SCREEN_WIDTH = 700
const useKunIsMobile = () => {
  const isSSR = useIsSSR()
  return !isSSR && window.screen.width <= MOBILE_SCREEN_WIDTH
}

// v2 选中项后面的勾: 描边的偏移量从 66 换到 44 时画出来 (带 200ms 过渡)
const SelectedIcon = ({ isSelected }: { isSelected: boolean }) => (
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
      style={{ transition: 'stroke-dashoffset 200ms ease' }}
    />
  </svg>
)

// v2 的高亮规则 (data-hover, 类名表据此画底色): 鼠标悬停; 手机上按下时; 桌面上聚焦但不是键盘焦点时
// (指针悬停把焦点移过来、自动聚焦的已选项); 虚拟焦点的列表 (Autocomplete) 聚焦即高亮
export const kunListItemHighlighted = (state: {
  shouldHighlightOnFocus: boolean
  isMobile: boolean
  isFocused: boolean
  isFocusVisible: boolean
  isHovered: boolean
  isPressed: boolean
}) =>
  (state.shouldHighlightOnFocus && state.isFocused) ||
  (state.isMobile
    ? state.isHovered || state.isPressed
    : state.isHovered || (state.isFocused && !state.isFocusVisible))

const ListOption = <T,>({
  item,
  state,
  variant,
  shouldHighlightOnFocus
}: {
  item: Node<T>
  state: ListState<T>
  variant: 'flat' | undefined
  shouldHighlightOnFocus: boolean
}) => {
  const ref = useRef<HTMLLIElement>(null)
  const itemProps = item.props as KunListItemProps
  const {
    optionProps,
    labelProps,
    isFocused,
    isSelected,
    isDisabled,
    isPressed
  } = useOption({ key: item.key }, state, ref)
  const { hoverProps, isHovered } = useHover({ isDisabled })
  // 键盘焦点按 li 自己的 DOM 焦点算 (v2 同样): 虚拟焦点 (Autocomplete) 时 DOM 焦点在输入框里, 项上不画
  // 焦点环, 只按上面的规则高亮
  const { focusProps, isFocusVisible } = useFocusRing()
  const isMobile = useKunIsMobile()
  const isSelectable = state.selectionManager.selectionMode !== 'none'
  const slots = v2Slots(v2ListboxItem, {
    variant,
    isDisabled,
    disableAnimation: false,
    hasTitleTextChild: typeof item.rendered === 'string',
    hasDescriptionTextChild: false
  })
  return (
    <li
      ref={ref}
      {...mergeProps(optionProps, focusProps, hoverProps)}
      data-selectable={dataAttr(isSelectable)}
      data-focus={dataAttr(isFocused)}
      data-hover={dataAttr(
        kunListItemHighlighted({
          shouldHighlightOnFocus,
          isMobile,
          isFocused,
          isFocusVisible,
          isHovered,
          isPressed
        })
      )}
      data-disabled={dataAttr(isDisabled)}
      data-selected={dataAttr(isSelected)}
      data-pressed={dataAttr(isPressed)}
      data-focus-visible={dataAttr(isFocusVisible)}
      className={cn(
        slots.base,
        itemProps.classNames?.base,
        itemProps.className
      )}
    >
      <span {...labelProps} data-label="true" className={slots.title}>
        {item.rendered}
      </span>
      {isSelectable && (
        <span
          aria-hidden="true"
          data-disabled={dataAttr(isDisabled)}
          className={slots.selectedIcon}
        >
          <SelectedIcon isSelected={isSelected} />
        </span>
      )}
      {itemProps.endContent}
    </li>
  )
}

export const KunListView = <T,>({
  state,
  options,
  listRef,
  variant,
  classNames,
  emptyContent,
  shouldHighlightOnFocus = false
}: KunListViewProps<T>) => {
  const { listBoxProps } = useListBox(options, state, listRef)
  return (
    <div data-slot="base" className={cn(LIST_SLOTS.base, classNames?.base)}>
      <ul
        ref={listRef}
        {...listBoxProps}
        data-slot="list"
        className={cn(LIST_SLOTS.list, classNames?.list)}
      >
        {state.collection.size === 0 && emptyContent !== undefined && (
          <li>
            <div data-slot="empty-content" className={LIST_SLOTS.emptyContent}>
              {emptyContent}
            </div>
          </li>
        )}
        {[...state.collection].map((item) => (
          <ListOption
            key={item.key}
            item={item}
            state={state}
            variant={variant}
            shouldHighlightOnFocus={shouldHighlightOnFocus}
          />
        ))}
      </ul>
    </div>
  )
}
