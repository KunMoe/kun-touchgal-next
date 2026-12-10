import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Pagination } from '../Pagination'

type PaginationProps = Parameters<typeof Pagination>[0]
const html = (props: Omit<PaginationProps, 'onChange'>) =>
  renderToStaticMarkup(h(Pagination, { ...props, onChange: () => {} }))

const items = (markup: string) =>
  [...markup.matchAll(/<li ([^>]*)>/g)].map((m) => m[1])
const labels = (markup: string) =>
  items(markup).map((attrs) => attrs.match(/aria-label="([^"]*)"/)![1])

describe('Pagination 的服务端标记', () => {
  it('nav > ul, 高亮 (cursor) 是 ul 的第一个子元素, 定位之前没有 data-moving', () => {
    const markup = html({ total: 12, page: 6, showControls: true })
    expect(markup).toMatch(
      /^<nav role="navigation" aria-label="分页" data-slot="base" data-controls="true" data-dots-jump="5" data-total="12" data-active-page="6" class="[^"]*"><ul data-slot="wrapper" class="[^"]*"><span aria-hidden="true" data-slot="cursor" class="[^"]*">6<\/span><li /
    )
    expect(markup).not.toContain('data-moving')
  })

  it('格子是 role="button" 的 li, 读屏文案是中文, 省略号写明跳几页', () => {
    const markup = html({ total: 12, page: 6, showControls: true })
    expect(labels(markup)).toEqual([
      '上一页',
      '第 1 页',
      '向前 5 页',
      '第 5 页',
      '第 6 页, 当前页',
      '第 7 页',
      '向后 5 页',
      '第 12 页',
      '下一页'
    ])
    for (const attrs of items(markup)) {
      expect(attrs).toContain('role="button"')
      expect(attrs).toContain('tabindex="0"')
    }
    expect(items(markup)[4]).toContain('aria-current="true"')
    expect(items(markup)[4]).toContain('data-active="true"')
  })

  it('首页的上一页、末页的下一页不可用, 移出 Tab 序列', () => {
    const first = items(html({ total: 3, page: 1, showControls: true }))
    expect(first[0]).toMatch(/tabindex="-1".*aria-disabled="true"/)
    expect(first[0]).toContain('data-slot="prev"')
    expect(first.at(-1)).not.toContain('aria-disabled')
    const last = items(html({ total: 3, page: 3, showControls: true }))
    expect(last.at(-1)).toMatch(/tabindex="-1".*aria-disabled="true"/)
    expect(last.at(-1)).toContain('data-slot="next"')
  })

  it('省略号带双箭头: 当前页之前的那个箭头朝前 (data-before)', () => {
    const markup = html({ total: 20, page: 10 })
    const arrows = [...markup.matchAll(/<svg [^>]*>/g)]
      .map((m) => m[0])
      .filter((tag) => tag.includes('role="presentation"'))
    expect(arrows).toHaveLength(2)
    expect(arrows[0]).toContain('data-before="true"')
    expect(arrows[1]).not.toContain('data-before')
  })

  it('aria-label 写了就用它', () => {
    expect(html({ total: 3, page: 1, 'aria-label': '回复分页' })).toMatch(
      /^<nav role="navigation" aria-label="回复分页"/
    )
  })

  it('isDisabled: 格子带 aria-disabled 但留在 Tab 序列里, 不加 data-disabled (外观只有 nav 的半透明)', () => {
    const markup = html({
      total: 3,
      page: 1,
      showControls: true,
      isDisabled: true
    })
    expect(markup).toMatch(/^<nav [^>]*class="[^"]*\bpointer-events-none\b/)
    const [prev, ...rest] = items(markup)
    // 上一页在首页本来就不可用: 照旧移出 Tab 序列
    expect(prev).toMatch(
      /tabindex="-1".*aria-disabled="true".*data-disabled="true"/
    )
    expect(rest).toHaveLength(4)
    for (const attrs of rest) {
      expect(attrs).toContain('tabindex="0"')
      expect(attrs).toContain('aria-disabled="true"')
      expect(attrs).not.toContain('data-disabled')
    }
  })

  it('不传 isDisabled 时只有自己不可用的格子带 aria-disabled', () => {
    const markup = html({ total: 3, page: 2, showControls: true })
    expect(markup).not.toContain('aria-disabled')
  })
})
