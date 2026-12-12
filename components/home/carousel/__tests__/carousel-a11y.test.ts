import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// 「随机一部游戏」按钮要路由器, 这里不渲染在 App Router 里
vi.mock('@bprogress/next/app', () => ({
  useRouter: () => ({ push: () => undefined })
}))

import { KunCarousel } from '~/components/home/carousel/KunCarousel'
import { KunMobileCard } from '~/components/home/carousel/MobileCard'
import type { HomeCarouselMetadata } from '~/components/home/carousel/mdx'

// 轮播的交互状态原来只认鼠标悬停 (T82 / F05-03 / C59): 键盘聚焦到左右箭头时它们连焦点环一起透明,
// 触屏上箭头永远透明却点得到, 桌面端 Tab 会停在被 overflow-hidden 裁掉的手机版卡片上。
// 这里钉住服务端渲染出来的标记; 聚焦时停止自动翻页、减少动态效果时不自动翻页要在浏览器里看
const posts: HomeCarouselMetadata[] = [0, 1, 2].map((i) => ({
  title: `post-${i}`,
  banner: `https://example.com/banner-${i}.avif`,
  description: '',
  date: '2026-01-01T00:00:00.000Z',
  authorName: 'kun',
  authorAvatar: 'https://example.com/avatar.avif',
  pin: true,
  directory: 'notice',
  link: '/doc/notice/kun'
}))

const html = renderToString(createElement(KunCarousel, { posts }))

const openingTag = (pattern: RegExp, markup = html) => {
  const tag = markup.match(/<[a-z][^>]*>/g)?.find((item) => pattern.test(item))
  expect(tag, `未找到匹配 ${pattern} 的标签`).toBeDefined()
  return tag!
}
const classesOf = (tag: string) =>
  tag.match(/ class="([^"]*)"/)![1].split(/\s+/)

describe('首页轮播的无障碍标记', () => {
  it('容器是带名字的轮播区域, 自动翻页期间不播报', () => {
    const region = openingTag(/aria-roledescription="轮播"/)
    expect(region).toContain('role="region"')
    expect(region).toContain('aria-label="置顶文章"')
    expect(region).toContain('aria-live="off"')
  })

  it('幻灯片是一个分组, 名字报出第几张与总数', () => {
    const slide = openingTag(/aria-roledescription="幻灯片"/)
    expect(slide).toContain('role="group"')
    expect(slide).toContain(`aria-label="第 1 张，共 ${posts.length} 张"`)
  })

  it.each(['上一张幻灯片', '下一张幻灯片'])(
    '「%s」按钮: 键盘焦点在轮播里时显示, 触屏上不出',
    (label) => {
      const classes = classesOf(openingTag(new RegExp(`aria-label="${label}"`)))
      expect(classes).toContain('opacity-0')
      expect(classes).toContain('group-hover:opacity-100')
      expect(classes).toContain('group-has-focus-visible:opacity-100')
      expect(classes).toContain('pointer-coarse:hidden')
      // Tailwind 没有 touch 变体, 写了也不出 CSS
      expect(classes.filter((name) => name.startsWith('touch:'))).toEqual([])
    }
  )

  it('手机版卡片在 sm 以上不渲染成盒子, 桌面版卡片在 sm 以下不渲染', () => {
    const mobile = renderToString(
      createElement(KunMobileCard, { posts, currentSlide: 0 })
    )
    // 卡片的根 (next/image 的 preload 排在它前面, 不能按「第一个标签」取)
    const root = openingTag(/ class="[^"]*\bbg-transparent\b/, mobile)
    expect(classesOf(root)).toContain('sm:hidden')
    // 两张卡片都带同一个标题链接; 各自只在自己的断点上进无障碍树与 Tab 序
    expect(html.match(/<h1\b/g)).toHaveLength(2)
    expect(classesOf(openingTag(/\bsm:block\b/))).toContain('hidden')
  })
})
