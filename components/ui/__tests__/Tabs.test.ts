import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import NextLink from 'next/link'
import { describe, expect, it } from 'vitest'
import { Tab, Tabs } from '../Tabs'
import type { KunTabProps } from '../Tabs'
import type { ReactElement } from 'react'

type TabsProps = Parameters<typeof Tabs>[0]
const html = (
  props: Omit<TabsProps, 'children'>,
  ...tabs: ReactElement<KunTabProps>[]
) => renderToStaticMarkup(h(Tabs, { ...props, children: tabs }))

// 详情页的写法: 四个标签都带 p-0, 只有访问过的面板有内容
const patchTabs = (selectedKey: string, kept: string[]) =>
  html(
    { selectedKey, destroyInactiveTabPanel: false },
    ...['introduction', 'resources', 'comments'].map((key) =>
      h(
        Tab,
        { key, title: key, className: 'p-0 min-w-20' },
        kept.includes(key) ? h('p', null, `${key} body`) : false
      )
    )
  )

const panels = (markup: string) =>
  [...markup.matchAll(/<div ([^>]*)data-slot="panel">/g)].map((m) => m[1])

describe('Tabs 的服务端标记', () => {
  it('面板是标签栏外层 (base) 之后的兄弟元素, 不包在同一个元素里; aria-label 只给标签栏', () => {
    const markup = html(
      { 'aria-label': '预览选项', defaultSelectedKey: 'a' },
      h(Tab, { key: 'a', title: 'A' }, h('p', null, 'a body')),
      h(Tab, { key: 'b', title: 'B' }, h('p', null, 'b body'))
    )
    expect(markup).toMatch(
      /^<div data-slot="base" class="[^"]*"><div data-slot="tabList" [^>]*aria-label="预览选项"/
    )
    expect(markup.match(/aria-label=/g)).toHaveLength(1)
    expect(markup).toMatch(
      /<\/button><\/div><\/div><div [^>]*data-slot="panel">/
    )
  })

  it('标签是 type="button" 的 button, 服务端不渲染选中指示 (cursor)', () => {
    const markup = html(
      { selectedKey: 'a' },
      h(Tab, { key: 'a', title: 'A' }),
      h(Tab, { key: 'b', title: 'B' })
    )
    expect(markup.match(/<button /g)).toHaveLength(2)
    expect(markup.match(/type="button"/g)).toHaveLength(2)
    expect(markup).toContain('role="tab"')
    expect(markup).toContain('data-selected="true"')
    expect(markup).not.toContain('data-slot="cursor"')
  })

  it('面板的类名并进当前选中的标签的 className (详情页靠 p-0 去掉面板内边距)', () => {
    const [panel] = panels(patchTabs('introduction', ['introduction']))
    expect(panel).toMatch(/class="[^"]*\bp-0\b[^"]*"/)
    expect(panel).not.toMatch(/\bpy-3\b|\bpx-1\b/)
  })

  it('缺省只渲染选中的面板', () => {
    const markup = html(
      { selectedKey: 'b' },
      h(Tab, { key: 'a', title: 'A' }, h('p', null, 'a body')),
      h(Tab, { key: 'b', title: 'B' }, h('p', null, 'b body'))
    )
    expect(markup).not.toContain('a body')
    expect(panels(markup)).toHaveLength(1)
    expect(panels(markup)[0]).toContain('role="tabpanel"')
  })

  it('destroyInactiveTabPanel={false}: 有内容的面板都在, 未选中的带 inert, 读屏属性只给选中的', () => {
    const markup = patchTabs('comments', ['introduction', 'comments'])
    const [intro, comments] = panels(markup)
    expect(panels(markup)).toHaveLength(2)
    expect(intro).toContain('data-inert="true"')
    expect(intro).toMatch(/(^|\s)inert=""/)
    expect(intro).not.toContain('role=')
    expect(comments).toContain('role="tabpanel"')
    expect(comments).not.toMatch(/(^|\s)(data-)?inert=/)
    expect(markup).not.toContain('resources body')
  })

  it('面板内容为 false 时仍指向面板, 没写面板内容的标签不指向', () => {
    expect(patchTabs('resources', ['introduction'])).toMatch(
      /data-key="resources"[^>]*aria-controls=/
    )
    const markup = html(
      { selectedKey: 'a' },
      h(Tab, { key: 'a', title: 'A' }),
      h(Tab, { key: 'b', title: 'B' })
    )
    expect(markup).not.toContain('aria-controls')
    expect(panels(markup)).toHaveLength(0)
  })

  it('as={Link} 的标签渲染成带 href 的链接, 仍是 role="tab"', () => {
    const markup = html(
      { 'aria-label': '用户活动', selectedKey: 'comment' },
      h(Tab, { key: 'galgame', as: NextLink, href: '/u/galgame', title: 'G' }),
      h(Tab, { key: 'comment', as: NextLink, href: '/u/comment', title: 'C' })
    )
    expect(markup).not.toContain('<button')
    expect(markup).toMatch(/<a [^>]*role="tab"[^>]*href="\/u\/galgame"/)
    expect(markup).toMatch(
      /<a [^>]*aria-selected="true"[^>]*href="\/u\/comment"/
    )
  })
})
