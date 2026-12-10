import { createElement } from 'react'
import type {
  Attributes,
  FunctionComponent,
  JSX,
  ReactElement,
  ReactNode
} from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { I18nProvider } from 'react-aria'
import type { Key, Selection } from 'react-stately'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow
} from '../Table'
import { v2Class, v2Slots } from '../v2/engine'
import { v2Spacer } from '../v2/spacer.gen'
import { v2Table } from '../v2/table.gen'

// 复选框是另一个族的模块 (会被换掉): 换成记下属性的桩, 只验表格这一侧交出去的东西
const checkboxCalls = vi.hoisted(() => [] as Record<string, unknown>[])
vi.mock('~/components/ui/Checkbox', async () => {
  const react = await import('react')
  return {
    Checkbox: (props: Record<string, unknown>) => {
      checkboxCalls.push(props)
      return react.createElement('kun-checkbox')
    }
  }
})

const STATIC = v2Slots(v2Table, {
  isSelectable: false,
  isMultiSelectable: false
})
const MULTI = v2Slots(v2Table, { isSelectable: true, isMultiSelectable: true })
const SPACER = v2Class(v2Spacer, {})
// 标记里的类名属性: & > ' 被转义
const cls = (className: string) =>
  `class="${className.replaceAll('&', '&amp;').replaceAll('>', '&gt;').replaceAll("'", '&#x27;')}"`

interface Item {
  id: number
  name: string
  count: number
}
const ITEMS: Item[] = [
  { id: 1, name: 'kun', count: 0 },
  { id: 2, name: 'moe', count: 7 },
  { id: 3, name: 'gal', count: 12 }
]
const COLUMNS = [
  { key: 'name', label: '名称' },
  { key: 'count', label: '数量' },
  { key: 'actions', label: '操作' }
]

const cellOf = (item: Item, columnKey: Key): ReactNode => {
  if (columnKey === 'name') return item.name
  if (columnKey === 'count') return item.count
  return createElement('button', { type: 'button' }, '编辑')
}

// .ts 里写不了 JSX。子元素照 react/no-children-prop 走 createElement 的第三个参数, 类型照组件自己的
// props 查 (含 children): createElement 的 ...children 是 ReactNode[], 收不下渲染函数, 也不查必填
const el = <P extends { children?: unknown }>(
  type: (props: P) => ReactElement | null,
  props: Omit<P, 'children'> & Attributes,
  children: P['children']
): JSX.Element =>
  createElement(type as FunctionComponent<P>, props as P, children as ReactNode)

// creator / galgame / user / resource 的写法: 列与行都是 items + 渲染函数
type Column = (typeof COLUMNS)[number]
const header = () =>
  el(TableHeader<Column>, { columns: COLUMNS }, (column) =>
    el(TableColumn, { key: column.key }, column.label)
  )
const body = (items: Item[], emptyContent?: ReactNode) =>
  el(TableBody<Item>, { items, emptyContent }, (item) =>
    el(TableRow, { key: item.id }, (columnKey) =>
      el(TableCell, {}, cellOf(item, columnKey))
    )
  )

// 站点在 app/providers.tsx 里给 react-aria 包了 zh-CN
const inSite = (table: JSX.Element) =>
  renderToStaticMarkup(el(I18nProvider, { locale: 'zh-CN' }, table))

const renderStatic = (
  items: Item[],
  extra: { bottomContent?: ReactNode; emptyContent?: ReactNode } = {}
) =>
  inSite(
    el(
      Table,
      { 'aria-label': '创作者列表', bottomContent: extra.bottomContent },
      [header(), body(items, extra.emptyContent)]
    )
  )

const renderSelectable = (
  selectedKeys: ReadonlySet<Key>,
  onSelectionChange: (keys: Selection) => void = () => undefined
) =>
  inSite(
    el(
      Table,
      {
        'aria-label': '资源列表',
        selectionMode: 'multiple',
        selectedKeys,
        onSelectionChange
      },
      [header(), body(ITEMS)]
    )
  )

const tagsOf = (markup: string, tag: string) =>
  [...markup.matchAll(new RegExp(`<${tag}\\s[^>]*>`, 'g'))].map((m) => m[0])
const tbodyOf = (markup: string) => markup.slice(markup.indexOf('<tbody'))
// 表体每一行: 行自己的开标签与行内全部单元格的开标签
const bodyRows = (markup: string) =>
  tbodyOf(markup)
    .split('</tr>')
    .filter((chunk) => chunk.includes('<tr '))
    .map((chunk) => ({
      tr: tagsOf(chunk, 'tr')[0],
      cells: tagsOf(chunk, 'td'),
      html: chunk
    }))
const flagsOf = (tag: string) =>
  [...tag.matchAll(/data-(first|middle|last|odd|selected)="true"/g)]
    .map((m) => m[1])
    .join(' ')

beforeEach(() => {
  checkboxCalls.length = 0
})

describe('Table: 不选的表 (creator / galgame / user / oidc)', () => {
  it('两层 div 包着 table(grid), 底部内容在 wrapper 里、表格之后; 类名出自冻结的 v2 表 (两个布尔都是 false 那一档)', () => {
    const markup = renderStatic(ITEMS, {
      bottomContent: createElement('nav', null, '分页')
    })
    expect(
      markup.startsWith(
        `<div ${cls(STATIC.base)}><div ${cls(STATIC.wrapper)}><table `
      )
    ).toBe(true)
    expect(markup.endsWith('</tbody></table><nav>分页</nav></div></div>')).toBe(
      true
    )
    const table = tagsOf(markup, 'table')[0]
    expect(table).toContain('aria-label="创作者列表"')
    expect(table).toContain('role="grid"')
    expect(table).toContain(cls(STATIC.table))
    expect(table).not.toContain('aria-multiselectable')
  })

  it('表头: thead > tr > th, 末尾是 v2 的 Spacer 行 (表头与第一行之间的 0.25rem)', () => {
    const markup = renderStatic(ITEMS)
    expect(markup).toContain(
      `<thead role="rowgroup" ${cls(STATIC.thead)}><tr role="row" ${cls(STATIC.tr)}><th `
    )
    const ths = tagsOf(markup, 'th')
    expect(ths).toHaveLength(3)
    for (const th of ths) {
      expect(th).toContain('role="columnheader"')
      expect(th).toContain(cls(STATIC.th))
    }
    expect(markup).toMatch(
      />名称<\/th><th [^>]*>数量<\/th><th [^>]*>操作<\/th>/
    )
    expect(markup).toContain(
      `</th></tr><tr tabindex="-1" aria-hidden="true" ${cls(SPACER)} style="margin-left:0.25rem;margin-top:0.25rem"></tr></thead><tbody role="rowgroup" ${cls(STATIC.tbody)}>`
    )
  })

  it('单元格: 文本与数字 (含 0) 包一层 span, 元素原样; 第一列是 rowheader; 行上没有 aria-selected / data-selected', () => {
    const markup = renderStatic(ITEMS)
    const [first] = bodyRows(markup)
    expect(first.cells).toHaveLength(3)
    expect(first.cells[0]).toContain('role="rowheader"')
    expect(first.cells[1]).toContain('role="gridcell"')
    for (const td of first.cells) expect(td).toContain(cls(STATIC.td))
    expect(first.html).toMatch(
      />(<span>kun<\/span>)<\/td><td [^>]*>(<span>0<\/span>)<\/td><td [^>]*><button type="button">编辑<\/button><\/td>$/
    )
    expect(tbodyOf(markup)).not.toContain('aria-selected')
    expect(tbodyOf(markup)).not.toContain('data-selected')
  })

  it('行的位置标记照 v2: 首行 first、末行 last、其余 middle; odd 照 v2 的算法 (下标 1、3 … 为真)', () => {
    expect(bodyRows(renderStatic(ITEMS)).map((r) => flagsOf(r.tr))).toEqual([
      'first',
      'middle odd',
      'last'
    ])
    const four = [...ITEMS, { id: 4, name: 'nya', count: 1 }]
    expect(bodyRows(renderStatic(four)).map((r) => flagsOf(r.tr))).toEqual([
      'first',
      'middle odd',
      'middle',
      'last odd'
    ])
    expect(
      bodyRows(renderStatic(ITEMS.slice(0, 1))).map((r) => flagsOf(r.tr))
    ).toEqual(['first last'])
  })

  it('oidc 的写法: 列是静态子元素, 行里的单元格是子元素数组', () => {
    const oidcHeader = el(TableHeader<object>, {}, [
      el(TableColumn, {}, '应用名'),
      el(TableColumn, {}, '状态')
    ])
    const oidcBody = el(TableBody<Item>, { items: ITEMS }, (item) =>
      el(TableRow, { key: item.id }, [
        el(TableCell, {}, item.name),
        el(TableCell, {}, createElement('b', null, '启用'))
      ])
    )
    const markup = inSite(
      el(Table, { 'aria-label': 'OIDC 应用列表' }, [oidcHeader, oidcBody])
    )
    expect(markup).toMatch(/>应用名<\/th><th [^>]*>状态<\/th>/)
    const rows = bodyRows(markup)
    expect(rows).toHaveLength(3)
    expect(rows[2].html).toMatch(
      /><span>gal<\/span><\/td><td [^>]*><b>启用<\/b><\/td>$/
    )
  })

  it('空表: tbody 带 data-empty, emptyContent 是一整行 gridcell, 横跨全部列', () => {
    expect(renderStatic([], { emptyContent: '暂无' })).toContain(
      `<tbody role="rowgroup" ${cls(STATIC.tbody)} data-empty="true"><tr role="row"><td ${cls(STATIC.emptyWrapper)} colSpan="3" role="gridcell">暂无</td></tr></tbody>`
    )
  })

  it('空表没写 emptyContent: 只有 data-empty, 没有占位行', () => {
    expect(renderStatic([])).toContain(
      `<tbody role="rowgroup" ${cls(STATIC.tbody)} data-empty="true"></tbody>`
    )
  })
})

describe('Table: 受控多选 (资源表)', () => {
  const headerCheckbox = () => checkboxCalls[0]
  const rowCheckboxes = () => checkboxCalls.slice(1)

  it('类名换成两个布尔都是 true 那一档; table 带 aria-multiselectable; 第一列是选择列', () => {
    expect(MULTI.td).not.toBe(STATIC.td)
    const markup = renderSelectable(new Set())
    expect(tagsOf(markup, 'table')[0]).toContain('aria-multiselectable="true"')
    const ths = tagsOf(markup, 'th')
    expect(ths).toHaveLength(4)
    expect(markup).toContain('role="columnheader" aria-colindex="1"')
    expect(markup).toMatch(/<th [^>]*><kun-checkbox><\/kun-checkbox><\/th>/)
    for (const row of bodyRows(markup)) {
      expect(row.cells).toHaveLength(4)
      for (const td of row.cells) expect(td).toContain(cls(MULTI.td))
      expect(row.html).toMatch(
        /<td [^>]*role="gridcell"[^>]*><kun-checkbox><\/kun-checkbox><\/td><td [^>]*role="rowheader"/
      )
    }
    expect(checkboxCalls).toHaveLength(4)
  })

  it('行与单元格的 aria-selected / data-selected 跟着受控的选中集', () => {
    const rows = bodyRows(renderSelectable(new Set(['2'])))
    expect(rows.map((r) => flagsOf(r.tr))).toEqual([
      'first',
      'middle odd selected',
      'last'
    ])
    expect(rows.map((r) => r.tr.match(/aria-selected="(\w+)"/)![1])).toEqual([
      'false',
      'true',
      'false'
    ])
    expect(
      rows[1].cells.every((td) => td.includes('data-selected="true"'))
    ).toBe(true)
    expect(rows[0].cells.some((td) => td.includes('data-selected'))).toBe(false)
  })

  it('交给复选框的属性只有约定的那几个, 文案取站点的 zh-CN', () => {
    const markup = renderSelectable(new Set(['2']))
    expect(Object.keys(headerCheckbox()).sort()).toEqual([
      'aria-label',
      'isDisabled',
      'isIndeterminate',
      'isSelected',
      'onValueChange'
    ])
    expect(headerCheckbox()['aria-label']).toBe('全选')
    expect(rowCheckboxes()).toHaveLength(3)
    rowCheckboxes().forEach((props, i) => {
      expect(Object.keys(props).sort()).toEqual([
        'aria-label',
        'aria-labelledby',
        'id',
        'isDisabled',
        'isSelected',
        'onValueChange'
      ])
      expect(props['aria-label']).toBe('选择')
      expect(props.isDisabled).toBe(false)
      expect(props.isSelected).toBe(i === 1)
      // 读屏名 = 「选择」+ 这一行的 rowheader 单元格
      const rowheaderId =
        bodyRows(markup)[i].cells[1].match(/ id="([^"]+)"/)![1]
      expect(props['aria-labelledby']).toBe(
        `${String(props.id)} ${rowheaderId}`
      )
    })
  })

  it('表头复选框三态: 一个没选 → 不勾; 选了一部分 → 半选; 全选了 → 勾上', () => {
    const states = [
      new Set<Key>(),
      new Set(['2']),
      new Set(['1', '2', '3'])
    ].map((keys) => {
      checkboxCalls.length = 0
      renderSelectable(keys)
      const { isSelected, isIndeterminate } = headerCheckbox()
      return { isSelected, isIndeterminate }
    })
    expect(states).toEqual([
      { isSelected: false, isIndeterminate: false },
      { isSelected: false, isIndeterminate: true },
      { isSelected: true, isIndeterminate: false }
    ])
  })

  it("表头复选框: 从没选或半选点下去, onSelectionChange 收到 'all'; 全选了再点收到空集", () => {
    const received: Selection[] = []
    const record = (keys: Selection) => received.push(keys)
    for (const keys of [new Set<Key>(), new Set(['2'])]) {
      checkboxCalls.length = 0
      renderSelectable(keys, record)
      ;(headerCheckbox().onValueChange as (v: boolean) => void)(true)
    }
    checkboxCalls.length = 0
    renderSelectable(new Set(['1', '2', '3']), record)
    ;(headerCheckbox().onValueChange as (v: boolean) => void)(false)
    expect(received.slice(0, 2)).toEqual(['all', 'all'])
    expect(received[2]).toBeInstanceOf(Set)
    expect([...(received[2] as Set<Key>)]).toEqual([])
  })

  it('行复选框: 只加入或移出这一行的 key, 其余已选的保留', () => {
    const received: Selection[] = []
    renderSelectable(new Set(['2']), (keys) => received.push(keys))
    const [first, second] = rowCheckboxes()
    ;(first.onValueChange as (v: boolean) => void)(true)
    ;(second.onValueChange as (v: boolean) => void)(false)
    expect(received.map((keys) => [...keys].sort())).toEqual([['1', '2'], []])
  })
})

// 只编译、不执行: 没实现的 v2 属性过不了 tsc。直接调用而不经 createElement (createElement 会从
// 第二个参数反推属性类型, 多写的属性在那里查不出来)
const noop = () => undefined
const base = {
  'aria-label': 'x',
  children: [header(), body([])] as [JSX.Element, JSX.Element]
}
const multiple = {
  selectionMode: 'multiple',
  selectedKeys: new Set<Key>(),
  onSelectionChange: noop
} as const
export const tableRejectsUnsupportedProps = () => [
  // @ts-expect-error aria-label 必填 (五张表都写了)
  Table({ children: base.children }),
  // @ts-expect-error 只做多选; 单选没有调用点
  Table({ ...base, ...multiple, selectionMode: 'single' }),
  // @ts-expect-error 只做受控: 写了 selectionMode 就要写选中集与回调
  Table({ ...base, selectionMode: 'multiple' }),
  // @ts-expect-error 选中集只在多选时写
  Table({ ...base, selectedKeys: new Set<Key>() }),
  // @ts-expect-error 选中集只收 Set, 不收 'all' (调用点把全选当场展开成 id)
  Table({ ...base, ...multiple, selectedKeys: 'all' }),
  // @ts-expect-error 没有调用点排序
  Table({ ...base, sortDescriptor: undefined }),
  // @ts-expect-error 没用到的外观属性
  Table({ ...base, isStriped: true }),
  // @ts-expect-error 没用到去掉 wrapper
  Table({ ...base, removeWrapper: true }),
  // @ts-expect-error 没有槽位覆盖
  Table({ ...base, classNames: { th: 'x' } }),
  // @ts-expect-error 底部内容只放 wrapper 里 (v2 缺省的 inside)
  Table({ ...base, bottomContentPlacement: 'outside' }),
  // @ts-expect-error 列不排序
  TableColumn({ children: 'a', allowsSorting: true }),
  // @ts-expect-error 列不设对齐
  TableColumn({ children: 'a', align: 'center' }),
  // @ts-expect-error 表体没有加载态 (调用点把骨架画在表格外面)
  TableBody({ children: [], isLoading: true }),
  // @ts-expect-error 表体没有加载内容
  TableBody({ children: [], loadingContent: 'x' }),
  // @ts-expect-error 行不收类名
  TableRow({ children: [], className: 'x' }),
  // @ts-expect-error 单元格不收类名
  TableCell({ children: 'x', className: 'x' })
]
