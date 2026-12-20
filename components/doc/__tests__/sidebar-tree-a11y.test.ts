import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KunTreeNode } from '~/lib/mdx/types'

const navigation = vi.hoisted(() => ({ pathname: '/doc' }))
vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname
}))

import { SidebarContent } from '../SidebarContent'

const file = (path: string): KunTreeNode => ({
  name: path.slice(path.lastIndexOf('/') + 1),
  label: path,
  path,
  date: '',
  type: 'file'
})

const directory = (path: string, children: KunTreeNode[]): KunTreeNode => ({
  name: path,
  label: path,
  path,
  date: '',
  children,
  type: 'directory'
})

const tree = directory('', [
  directory('notice', [file('notice/a'), file('notice/b')]),
  directory('post', [file('post/c')])
])

const render = () =>
  renderToStaticMarkup(createElement(SidebarContent, { tree }))

// 每个目录: 按钮的展开状态、它指向的子列表、子列表外层是否 inert
const readDirectories = (html: string) =>
  [
    ...html.matchAll(
      /<button[^>]*aria-expanded="(\w+)"[^>]*aria-controls="([^"]+)"[^>]*>.*?<\/button><div([^>]*)><ul id="([^"]+)"/g
    )
  ].map(([, expanded, controls, wrapper, listId]) => ({
    expanded: expanded === 'true',
    inert: /\sinert=""/.test(wrapper),
    controlsList: controls === listId
  }))

describe('文档侧栏树的可访问性', () => {
  beforeEach(() => {
    navigation.pathname = '/doc'
  })

  it('整棵树只有一个带名字的导航地标', () => {
    const navs = render().match(/<nav[^>]*>/g)

    expect(navs).toHaveLength(1)
    expect(navs?.[0]).toContain('aria-label="文档目录"')
  })

  it('/doc 首页两个目录都折叠, 里面的链接都在 inert 容器里', () => {
    expect(readDirectories(render())).toEqual([
      { expanded: false, inert: true, controlsList: true },
      { expanded: false, inert: true, controlsList: true }
    ])
  })

  it('文章页只展开所在目录, 展开的不带 inert', () => {
    navigation.pathname = '/doc/post/c'

    expect(readDirectories(render())).toEqual([
      { expanded: false, inert: true, controlsList: true },
      { expanded: true, inert: false, controlsList: true }
    ])
  })
})
