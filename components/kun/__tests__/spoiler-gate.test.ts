import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { KunSpoilerGate } from '~/components/kun/SpoilerGate'
import { CommentContent } from '~/components/patch/comment/CommentContent'
import { RatingCard } from '~/components/patch/rating/RatingCard'
import { UserRatingCard } from '~/components/user/rating/Card'
import { withChildren } from '~/components/ui/__tests__/markup'
import type { KunSafeHtml } from '~/types/content'
import type { KunIsoDate } from '~/types/date'

// 评价卡片的作者名片要路由上下文, 与这里无关
vi.mock('~/components/kun/floating-card/KunUser', () => ({
  KunUser: () => null
}))

// 没有 DOM 测试层: 只断言服务端标记。揭示前后焦点不丢, 靠的是开关在两种状态下是树上同一个位置、
// 同一种元素 (React 复用这个 DOM 节点), 这里拿两份标记的开标签对照
const BODY = '剧透正文'
const labels = { reveal: '包含剧透 — 点击显示', hide: '包含剧透 — 点击隐藏' }

const render = (props: { isSpoiler: boolean; isRevealed: boolean }) =>
  renderToStaticMarkup(
    withChildren(
      KunSpoilerGate,
      { ...props, labels, onRevealedChange: () => {} },
      createElement('p', null, BODY)
    )
  )

const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? []

// 没有这个开标签时取到 undefined, 断言自己会红
const attr = (tag: string | undefined, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag ?? '')?.[1]

// 去掉随状态变化的那一个属性之后的开标签
const withoutExpanded = (tag: string) =>
  tag.replace(/\saria-expanded="\w+"/, '')

describe('KunSpoilerGate', () => {
  it('揭示之前: 只有一个可聚焦的原生按钮, 正文不在标记里', () => {
    const html = render({ isSpoiler: true, isRevealed: false })
    const [button, ...rest] = buttons(html)

    expect(rest).toEqual([])
    expect(attr(button, 'type')).toBe('button')
    expect(attr(button, 'aria-expanded')).toBe('false')
    expect(attr(button, 'aria-controls')).toBeTruthy()
    expect(attr(button, 'tabindex')).toBeUndefined()
    expect(html).toContain(labels.reveal)
    expect(html).not.toContain(BODY)
  })

  it('揭示之后: 同一个按钮标成展开, aria-controls 指向装着正文的容器', () => {
    const html = render({ isSpoiler: true, isRevealed: true })
    const [button, ...rest] = buttons(html)
    const controls = attr(button, 'aria-controls')

    expect(rest).toEqual([])
    expect(controls).toBeTruthy()
    expect(attr(button, 'aria-expanded')).toBe('true')
    expect(html).toContain(labels.hide)
    expect(html).toContain(`<div id="${controls}"><p>${BODY}</p></div>`)
  })

  it('两种状态下开关是外层容器的第一个子元素, 开标签只差 aria-expanded', () => {
    const hidden = render({ isSpoiler: true, isRevealed: false })
    const revealed = render({ isSpoiler: true, isRevealed: true })
    const head = (html: string) =>
      withoutExpanded(/^<div[^>]*><button[^>]*>/.exec(html)?.[0] ?? '')

    expect(head(hidden)).not.toBe('')
    expect(head(hidden)).toBe(head(revealed))
  })

  it('没有剧透时不出开关, 原样渲染正文', () => {
    const html = render({ isSpoiler: false, isRevealed: false })

    expect(html).toBe(`<p>${BODY}</p>`)
  })
})

// 三个宿主各自接上了这个开关: 剧透内容首屏是收起的, 标记里只有开关、没有正文
describe('剧透揭示的宿主', () => {
  const created = '2026-01-01T00:00:00.000Z' as KunIsoDate
  const user = { id: 7, name: '作者', avatar: '' }
  const rating = {
    id: 1,
    uniqueId: 'rating01',
    recommend: 'yes',
    overall: 8,
    playStatus: 'finished',
    shortSummary: '剧透短评',
    spoilerLevel: 'portion',
    status: 0,
    isLike: false,
    likeCount: 0,
    userId: 7,
    patchId: 1,
    created,
    updated: created,
    user
  }

  const expectCollapsed = (html: string, secret: string) => {
    const [button, ...rest] = buttons(html).filter((tag) =>
      tag.includes('aria-expanded')
    )
    expect(rest).toEqual([])
    expect(attr(button, 'type')).toBe('button')
    expect(attr(button, 'aria-expanded')).toBe('false')
    expect(html).not.toContain(secret)
  }

  it('评论', () => {
    const html = renderToStaticMarkup(
      createElement(CommentContent, {
        comment: {
          id: 1,
          uniqueId: 'comment1',
          content: '<p>剧透评论正文</p>' as KunSafeHtml,
          isLike: false,
          isSpoiler: true,
          status: 0,
          likeCount: 0,
          parentId: null,
          userId: 7,
          patchId: 1,
          created,
          updated: created,
          reply: [],
          user
        }
      })
    )

    expectCollapsed(html, '剧透评论正文')
  })

  it('详情页的评价', () => {
    const html = renderToStaticMarkup(
      createElement(RatingCard, {
        rating,
        patchId: 1,
        onRatingUpdated: () => {},
        onDeleted: () => {}
      })
    )

    expectCollapsed(html, rating.shortSummary)
  })

  it('个人主页的评价', () => {
    const html = renderToStaticMarkup(
      createElement(UserRatingCard, {
        rating: {
          ...rating,
          patchUniqueId: 'patch001',
          patchName: '作品',
          like: 0
        }
      })
    )

    expectCollapsed(html, rating.shortSummary)
  })
})
