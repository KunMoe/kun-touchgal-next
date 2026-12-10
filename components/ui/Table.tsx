'use client'

import { useRef } from 'react'
import type { ReactElement, ReactNode } from 'react'
import {
  mergeProps,
  useFocusRing,
  useHover,
  useTable,
  useTableCell,
  useTableColumnHeader,
  useTableHeaderRow,
  useTableRow,
  useTableRowGroup,
  useTableSelectAllCheckbox,
  useTableSelectionCheckbox
} from 'react-aria'
import {
  Cell,
  Column,
  Row,
  TableBody as StatelyTableBody,
  TableHeader as StatelyTableHeader,
  useTableState
} from 'react-stately'
import type {
  Key,
  Selection,
  TableBodyProps as StatelyTableBodyProps,
  TableHeaderProps as StatelyTableHeaderProps,
  TableState
} from 'react-stately'
import { Checkbox } from './Checkbox'
import { v2Class, v2Slots } from './v2/engine'
import { v2Spacer } from './v2/spacer.gen'
import { v2Table } from './v2/table.gen'

// v2 Table 族 (@heroui/table 2.2.23) 换成 react-aria 的表格 hook + 冻结的 v2 类名表, DOM 逐元素照 v2。
// 语义照 v2 保留成 react-aria 的 grid (role=grid、行与单元格之间的方向键漫游、选择): v2 自己就是它,
// 换掉语义要另外裁定。表头、列、表体、行、单元格仍是 react-stately 的集合构造器 (按子元素的类型读
// getCollectionNode 建集合), 所以这个模块仍然「按子元素的类型认子项」, 只能在客户端模块里用。
// 没有调用点写的 v2 属性一律不收, 写了编译不过。

type TableGridNode = TableState<object>['collection']['body']

// 管理后台的五张表都不写变体; 只有「能不能多选」随调用点变 (资源表写了 selectionMode="multiple")。
// v2 两个布尔都明确传 false, 表里 isMultiSelectable: false 那一档有类 (行首尾单元格的圆角)
const STATIC_SLOTS = v2Slots(v2Table, {
  isSelectable: false,
  isMultiSelectable: false
})
const MULTI_SLOTS = v2Slots(v2Table, {
  isSelectable: true,
  isMultiSelectable: true
})
type TableSlots = typeof STATIC_SLOTS

// v2 在表头行组末尾放一个 <Spacer as="tr" y={1} />: 表头与第一行之间的 0.25rem
const SPACER = v2Class(v2Spacer, {})
const SPACER_STYLE = { marginLeft: '0.25rem', marginTop: '0.25rem' }

interface TableCommonProps {
  'aria-label': string
  // v2 的 bottomContentPlacement 缺省 inside: 放在带底色的 wrapper 里、表格下面
  bottomContent?: ReactNode
  children: [
    ReactElement<StatelyTableHeaderProps<object>>,
    ReactElement<StatelyTableBodyProps<object>>
  ]
}

// 选择只做受控多选 (资源表); 不选的表三个属性都不写。选中集只收 Set: 调用点把表头全选的 'all'
// 当场展开成显式的 id, 而 v2 的 Iterable<Key> 会让一个字符串被当成逐字符的键收下
type TableSelectionProps =
  | {
      selectionMode: 'multiple'
      selectedKeys: ReadonlySet<Key>
      onSelectionChange: (keys: Selection) => void
    }
  | {
      selectionMode?: never
      selectedKeys?: never
      onSelectionChange?: never
    }

type TableProps = TableCommonProps & TableSelectionProps

export const Table = ({
  'aria-label': ariaLabel,
  bottomContent,
  children,
  selectionMode,
  selectedKeys,
  onSelectionChange
}: TableProps) => {
  const ref = useRef<HTMLTableElement>(null)
  const isMultiple = selectionMode === 'multiple'
  const state = useTableState<object>({
    children,
    selectionMode,
    selectedKeys,
    onSelectionChange,
    showSelectionCheckboxes: isMultiple
  })
  const { gridProps } = useTable({ 'aria-label': ariaLabel }, state, ref)
  const slots = isMultiple ? MULTI_SLOTS : STATIC_SLOTS
  const { collection } = state

  return (
    <div className={slots.base}>
      <div className={slots.wrapper}>
        <table
          ref={ref}
          {...gridProps}
          // 同 v2: 去掉按键找行 (typeahead) 的捕获, 单元格里的输入框打空格不被它吞掉
          onKeyDownCapture={undefined}
          className={slots.table}
        >
          <HeadGroup slots={slots}>
            {collection.headerRows.map((headerRow) => (
              <HeaderRow
                key={headerRow.key}
                node={headerRow}
                slots={slots}
                state={state}
              >
                {[...headerRow.childNodes].map((column) =>
                  column.props?.isSelectionCell ? (
                    <SelectAllCell
                      key={column.key}
                      node={column}
                      slots={slots}
                      state={state}
                    />
                  ) : (
                    <ColumnHeader
                      key={column.key}
                      node={column}
                      slots={slots}
                      state={state}
                    />
                  )
                )}
              </HeaderRow>
            ))}
            <tr
              tabIndex={-1}
              aria-hidden="true"
              className={SPACER}
              style={SPACER_STYLE}
            />
          </HeadGroup>
          <BodyGroup isSelectable={isMultiple} slots={slots} state={state} />
        </table>
        {bottomContent}
      </div>
    </div>
  )
}

const HeadGroup = ({
  slots,
  children
}: {
  slots: TableSlots
  children: ReactNode
}) => {
  const { rowGroupProps } = useTableRowGroup()
  return (
    <thead {...rowGroupProps} className={slots.thead}>
      {children}
    </thead>
  )
}

interface TablePartProps {
  node: TableGridNode
  slots: TableSlots
  state: TableState<object>
}

const HeaderRow = ({
  node,
  slots,
  state,
  children
}: TablePartProps & { children: ReactNode }) => {
  const ref = useRef<HTMLTableRowElement>(null)
  const { rowProps } = useTableHeaderRow({ node }, state, ref)
  return (
    <tr ref={ref} {...rowProps} className={slots.tr}>
      {children}
    </tr>
  )
}

// v2 的 data-hover / data-sortable 只在可排序的列上出现; 没有调用点排序, 只剩焦点环
const ColumnHeader = ({ node, slots, state }: TablePartProps) => {
  const ref = useRef<HTMLTableCellElement>(null)
  const { columnHeaderProps } = useTableColumnHeader({ node }, state, ref)
  const { isFocusVisible, focusProps } = useFocusRing()
  return (
    <th
      ref={ref}
      colSpan={node.colspan}
      data-focus-visible={isFocusVisible || undefined}
      {...mergeProps(columnHeaderProps, focusProps)}
      className={slots.th}
    >
      {node.rendered}
    </th>
  )
}

// 复选框只经 ./Checkbox 的公开组件画 (v2 在这里画的也是它自己的 Checkbox), 只传两边约定的那几个属性:
// react-aria 给的 isSelected / isDisabled / isIndeterminate, onChange 改名 onValueChange。
// 读屏名在这里写死: react-aria 的 zh-CN 文案也是这两个词, 但它给的 aria-label 类型上可以没有, 而
// Checkbox 要求一定有名字; 行复选框另由 hook 的 aria-labelledby 接上行名 (念出「选择 + 行名」)
const SELECT_ALL_LABEL = '全选'
const SELECT_ROW_LABEL = '选择'

const SelectAllCell = ({ node, slots, state }: TablePartProps) => {
  const ref = useRef<HTMLTableCellElement>(null)
  const { columnHeaderProps } = useTableColumnHeader({ node }, state, ref)
  const { isFocusVisible, focusProps } = useFocusRing()
  const { checkboxProps } = useTableSelectAllCheckbox(state)
  return (
    <th
      ref={ref}
      data-focus-visible={isFocusVisible || undefined}
      {...mergeProps(columnHeaderProps, focusProps)}
      className={slots.th}
    >
      <Checkbox
        aria-label={SELECT_ALL_LABEL}
        isSelected={checkboxProps.isSelected}
        isIndeterminate={checkboxProps.isIndeterminate}
        isDisabled={checkboxProps.isDisabled}
        onValueChange={checkboxProps.onChange}
      />
    </th>
  )
}

const BodyGroup = ({
  isSelectable,
  slots,
  state
}: Omit<TablePartProps, 'node'> & { isSelectable: boolean }) => {
  const { rowGroupProps } = useTableRowGroup()
  const { collection } = state
  const emptyContent = collection.body.props?.emptyContent as ReactNode
  const isEmpty = collection.size === 0
  return (
    <tbody
      {...rowGroupProps}
      className={slots.tbody}
      data-empty={isEmpty || undefined}
    >
      {[...collection.body.childNodes].map((row) => (
        <BodyRow
          key={row.key}
          isSelectable={isSelectable}
          node={row}
          slots={slots}
          state={state}
        >
          {[...row.childNodes].map((cell) =>
            cell.props?.isSelectionCell ? (
              <CheckboxCell
                key={cell.key}
                node={cell}
                rowKey={row.key}
                slots={slots}
                state={state}
              />
            ) : (
              <BodyCell
                key={cell.key}
                node={cell}
                rowKey={row.key}
                slots={slots}
                state={state}
              />
            )
          )}
        </BodyRow>
      ))}
      {isEmpty && emptyContent ? (
        <tr role="row">
          <td
            className={slots.emptyWrapper}
            colSpan={collection.columnCount}
            role="gridcell"
          >
            {emptyContent}
          </td>
        </tr>
      ) : null}
    </tbody>
  )
}

// 行的 data-* 照 v2 一个不少: 表里多选那几档的圆角与悬停底色靠 first / middle / last / hover / selected
const BodyRow = ({
  isSelectable,
  node,
  slots,
  state,
  children
}: TablePartProps & { isSelectable: boolean; children: ReactNode }) => {
  const ref = useRef<HTMLTableRowElement>(null)
  const { rowProps } = useTableRow({ node }, state, ref)
  const { isFocusVisible, focusProps } = useFocusRing()
  const isDisabled = state.disabledKeys.has(node.key)
  const { isHovered, hoverProps } = useHover({ isDisabled })
  const isFirst = node.key === state.collection.getFirstKey()
  const isLast = node.key === state.collection.getLastKey()
  // v2 的写法: index 为 0 时也算偶数行
  const isOdd = node.index ? (node.index + 1) % 2 === 0 : false
  return (
    <tr
      ref={ref}
      data-disabled={isDisabled || undefined}
      data-first={isFirst || undefined}
      data-focus-visible={isFocusVisible || undefined}
      data-hover={isHovered || undefined}
      data-last={isLast || undefined}
      data-middle={(!isFirst && !isLast) || undefined}
      data-odd={isOdd || undefined}
      data-selected={state.selectionManager.isSelected(node.key) || undefined}
      {...mergeProps(rowProps, focusProps, isSelectable ? hoverProps : {})}
      className={slots.tr}
    >
      {children}
    </tr>
  )
}

interface TableCellPartProps extends TablePartProps {
  rowKey: Key
}

const BodyCell = ({ node, rowKey, slots, state }: TableCellPartProps) => {
  const ref = useRef<HTMLTableCellElement>(null)
  const { gridCellProps } = useTableCell({ node }, state, ref)
  const { isFocusVisible, focusProps } = useFocusRing()
  // v2 把纯文本 / 数字包一层 span: 表里 td 的 [&>*]:relative / z-1 让内容盖在选中底色之上
  const content =
    typeof node.rendered === 'object' || typeof node.rendered === 'function' ? (
      node.rendered
    ) : (
      <span>{node.rendered}</span>
    )
  return (
    <td
      ref={ref}
      data-focus-visible={isFocusVisible || undefined}
      data-selected={state.selectionManager.isSelected(rowKey) || undefined}
      {...mergeProps(gridCellProps, focusProps)}
      className={slots.td}
    >
      {content}
    </td>
  )
}

const CheckboxCell = ({ node, rowKey, slots, state }: TableCellPartProps) => {
  const ref = useRef<HTMLTableCellElement>(null)
  const { gridCellProps } = useTableCell({ node }, state, ref)
  const { isFocusVisible, focusProps } = useFocusRing()
  const { checkboxProps } = useTableSelectionCheckbox(
    { key: node.parentKey ?? node.key },
    state
  )
  return (
    <td
      ref={ref}
      data-focus-visible={isFocusVisible || undefined}
      data-selected={state.selectionManager.isSelected(rowKey) || undefined}
      {...mergeProps(gridCellProps, focusProps)}
      className={slots.td}
    >
      <Checkbox
        id={checkboxProps.id}
        aria-label={SELECT_ROW_LABEL}
        aria-labelledby={checkboxProps['aria-labelledby']}
        isSelected={checkboxProps.isSelected}
        isDisabled={checkboxProps.isDisabled}
        onValueChange={checkboxProps.onChange}
      />
    </td>
  )
}

// 集合构造器: 渲染时什么也不出, useTableState 按元素类型上的 getCollectionNode 读它们的属性。
// 类型收窄到调用点用到的写法 (列表头与表体可以给 columns / items 再用渲染函数)
interface TableHeaderProps<T> {
  columns?: T[]
  children: ReactElement | ReactElement[] | ((column: T) => ReactElement)
}

interface TableColumnProps {
  children: ReactNode
}

interface TableBodyProps<T> {
  items?: T[]
  // 没有行时整行显示的占位 (v2 的 emptyContent); 由上面的 BodyGroup 从集合里读出来画
  emptyContent?: ReactNode
  children: ReactElement | ReactElement[] | ((item: T) => ReactElement)
}

interface TableRowProps {
  children: ReactElement | ReactElement[] | ((columnKey: Key) => ReactElement)
}

interface TableCellProps {
  children: ReactNode
}

export const TableHeader = StatelyTableHeader as <T extends object>(
  props: TableHeaderProps<T>
) => ReactElement
export const TableColumn = Column as (props: TableColumnProps) => ReactElement
export const TableBody = StatelyTableBody as <T extends object>(
  props: TableBodyProps<T>
) => ReactElement
export const TableRow = Row as (props: TableRowProps) => ReactElement
export const TableCell = Cell as (props: TableCellProps) => ReactElement
