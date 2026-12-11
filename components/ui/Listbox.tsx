'use client'

import { useRef } from 'react'
import { useListState } from 'react-stately'
import { KunListItem, KunListView } from './listView'
import type { ReactElement } from 'react'
import type { Key, ListProps, Selection } from 'react-stately'
import type { KunListItemProps } from './listView'

// v2 Listbox 的调用面, 列表本身在 listView.tsx (行为取 react-aria 的 useListState / useListBox /
// useOption, 外观取冻结的 v2 listbox 表)。调用点的写法不变: <Listbox> 里放 <ListboxItem key>, 子项由
// react-stately 的集合按元素收集 (v2 的 ListboxItem 就是 react-stately 的 Item), 所以只能在客户端模块里
// 用 (执法在 __tests__/server-graph-heroui.test.ts)。
// 只收调用点用到的属性, 其余 v2 属性写了编译不过

export const ListboxItem = KunListItem

type KunListboxChild = ReactElement<KunListItemProps>

interface KunListboxProps<T> {
  'aria-label': string
  classNames?: { base?: string; list?: string }
  items?: Iterable<T>
  selectionMode?: 'single'
  variant?: 'flat'
  disabledKeys?: Iterable<Key>
  onSelectionChange?: (keys: Selection) => void
  onAction?: (key: Key) => void
  children: KunListboxChild | KunListboxChild[] | ((item: T) => KunListboxChild)
}

export const Listbox = <T extends object>({
  'aria-label': ariaLabel,
  classNames,
  items,
  selectionMode,
  variant,
  disabledKeys,
  onSelectionChange,
  onAction,
  children
}: KunListboxProps<T>) => {
  const listRef = useRef<HTMLUListElement>(null)
  const state = useListState<T>({
    items,
    children: children as ListProps<T>['children'],
    selectionMode,
    disabledKeys,
    onSelectionChange
  })
  return (
    <KunListView
      state={state}
      options={{ 'aria-label': ariaLabel, onAction }}
      listRef={listRef}
      variant={variant}
      classNames={classNames}
    />
  )
}
