import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { cn } from '~/utils/cn'
import { Listbox, ListboxItem } from '../Listbox'
import { kunListItemHighlighted } from '../listView'
import { v2Slots } from '../v2/engine'
import { v2Listbox, v2ListboxItem } from '../v2/listbox.gen'
import { withChildren } from './markup'

// 列表 (listView.tsx) 由 Listbox、Select、Autocomplete 共用; 这里经 Listbox 看它的服务端标记。
// 期望的类名从同一张冻结表算出来, 不抄类名 (Tailwind 会扫测试文件)。键盘与指针的行为 (焦点、
// 逐字查找、回车选中) 在浮层批的录制与浏览器里核对
type ListboxProps = Parameters<typeof Listbox<object>>[0]

const render = (props: Partial<Omit<ListboxProps, 'children'>> = {}) =>
  renderToStaticMarkup(
    withChildren(
      Listbox<object>,
      { 'aria-label': '提及', ...props },
      withChildren(ListboxItem, { key: 'a', textValue: 'alice' }, 'alice'),
      withChildren(
        ListboxItem,
        {
          key: 'b',
          textValue: 'bob',
          isDisabled: true,
          className: 'x',
          endContent: createElement('i', null, '尾')
        },
        createElement('span', null, 'bob')
      )
    )
  )

const tagWith = (html: string, attribute: string) => {
  const at = html.indexOf(attribute)
  return at < 0
    ? ''
    : html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1)
}
const attr = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]

// 与 listView.tsx 交给表的取值相同
const itemSlots = (
  variant: 'flat' | undefined,
  isDisabled: boolean,
  hasTitleTextChild: boolean
) =>
  v2Slots(v2ListboxItem, {
    variant,
    isDisabled,
    disableAnimation: false,
    hasTitleTextChild,
    hasDescriptionTextChild: false
  })

describe('列表项的高亮 (v2 的 data-hover 规则)', () => {
  const none = {
    shouldHighlightOnFocus: false,
    isMobile: false,
    isFocused: false,
    isFocusVisible: false,
    isHovered: false,
    isPressed: false
  }

  it.each([
    ['什么都没有', {}, false],
    ['桌面: 悬停', { isHovered: true }, true],
    // 指针悬停把焦点移过来、打开时自动聚焦已选项: 不是键盘焦点, 画成悬停
    ['桌面: 聚焦但不是键盘焦点', { isFocused: true }, true],
    // 键盘焦点画焦点环, 不再画底色
    ['桌面: 键盘焦点', { isFocused: true, isFocusVisible: true }, false],
    ['桌面: 只是按下', { isPressed: true }, false],
    ['手机: 按下', { isMobile: true, isPressed: true }, true],
    ['手机: 悬停', { isMobile: true, isHovered: true }, true],
    ['手机: 聚焦', { isMobile: true, isFocused: true }, false],
    // Autocomplete 的虚拟焦点: 聚焦的项一律高亮
    [
      '聚焦即高亮: 键盘焦点也高亮',
      { shouldHighlightOnFocus: true, isFocused: true, isFocusVisible: true },
      true
    ],
    [
      '聚焦即高亮: 手机上也高亮',
      { shouldHighlightOnFocus: true, isMobile: true, isFocused: true },
      true
    ]
  ] as const)('%s', (_name, state, expected) => {
    expect(kunListItemHighlighted({ ...none, ...state })).toBe(expected)
  })
})

describe('Listbox 的服务端标记', () => {
  it('base 的 div 包着 ul: 列表的角色与名字在 ul 上 (base 上不写 aria-label), 调用点的 base 类追加在后', () => {
    const html = render({ classNames: { base: 'w-64' } })
    const slots = v2Slots(v2Listbox, {})
    const base = tagWith(html, ' data-slot="base"')
    const list = tagWith(html, ' data-slot="list"')

    expect(html.startsWith(base)).toBe(true)
    expect(attr(base, 'class')).toBe(cn(slots.base, 'w-64'))
    expect(attr(base, 'aria-label')).toBeUndefined()
    expect(list.startsWith('<ul ')).toBe(true)
    expect(attr(list, 'role')).toBe('listbox')
    expect(attr(list, 'aria-label')).toBe('提及')
    expect(attr(list, 'class')).toBe(slots.list)
  })

  it('每项一个 li: 标题在 data-label 的 span 里, 可选时后面是勾, endContent 在最后', () => {
    const html = render({ selectionMode: 'single', variant: 'flat' })
    const alice = tagWith(html, ' data-key="a"')
    const bob = tagWith(html, ' data-key="b"')

    expect(alice.startsWith('<li ')).toBe(true)
    expect(attr(alice, 'role')).toBe('option')
    expect(attr(alice, 'data-selectable')).toBe('true')
    expect(attr(alice, 'class')).toBe(itemSlots('flat', false, true).base)
    expect(attr(bob, 'class')).toBe(
      cn(itemSlots('flat', true, false).base, 'x')
    )
    expect(attr(bob, 'data-disabled')).toBe('true')
    expect(attr(bob, 'aria-disabled')).toBe('true')

    // 纯文字的标题带截断, 元素标题不带 (表里的 hasTitleTextChild)
    const titles = [...html.matchAll(/<span [^>]*data-label="true"[^>]*>/g)]
    expect(titles.map(([tag]) => attr(tag, 'class'))).toEqual([
      itemSlots('flat', false, true).title,
      itemSlots('flat', true, false).title
    ])

    const bobItem = html.slice(html.indexOf(bob))
    const order = [
      bobItem.indexOf('data-label="true"'),
      bobItem.indexOf('<svg'),
      bobItem.indexOf('<i>尾</i>')
    ]
    expect(order.every((at) => at > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it('不可选的列表没有勾, 也不写 data-selectable', () => {
    const html = render()

    expect(html).not.toContain('<svg')
    expect(html).not.toContain('data-selectable')
  })

  it('空列表只有一个空的 ul: 没有缺省的空列表文字', () => {
    const html = renderToStaticMarkup(
      withChildren(Listbox<object>, { 'aria-label': '屏蔽标签', items: [] })
    )

    expect(html).toMatch(/<ul [^>]*><\/ul>/)
  })
})

// 只编译、不执行: 没有实现的 v2 属性写了过不了 tsc
export const listboxRejectsUnimplementedProps = () => [
  Listbox({
    'aria-label': '提及',
    // @ts-expect-error 没有缺省的空列表文字, 也不收 emptyContent
    emptyContent: '没有内容',
    children: []
  }),
  Listbox({
    'aria-label': '提及',
    // @ts-expect-error 只收调用点用到的 flat
    variant: 'solid',
    children: []
  }),
  ListboxItem({
    textValue: 'a',
    // @ts-expect-error 没有 description 槽
    description: '说明',
    children: 'a'
  })
]
