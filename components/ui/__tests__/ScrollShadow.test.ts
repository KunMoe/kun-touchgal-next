import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ScrollShadow, scrollOverflowAttrs } from '../ScrollShadow'

// 遮罩取舍照 v2 的 useDataScrollOverflow (竖向、offset 0): 上下都有没露出来的内容时只写
// data-top-bottom-scroll, 否则两侧各写 true / false
describe('scrollOverflowAttrs', () => {
  it.each([
    ['没有溢出', [0, 100, 100], { top: 'false', bottom: 'false', both: null }],
    ['在顶端', [0, 100, 300], { top: 'false', bottom: 'true', both: null }],
    ['在中间', [50, 100, 300], { top: null, bottom: null, both: 'true' }],
    ['在底端', [200, 100, 300], { top: 'true', bottom: 'false', both: null }],
    // 小数的滚动位置差一点到底, 照 v2 仍算下方有内容
    [
      '差半个像素到底',
      [199.5, 100, 300],
      { top: null, bottom: null, both: 'true' }
    ]
  ] as const)('%s', (_, [scrollTop, clientHeight, scrollHeight], expected) => {
    expect(scrollOverflowAttrs(scrollTop, clientHeight, scrollHeight)).toEqual({
      'data-top-scroll': expected.top,
      'data-bottom-scroll': expected.bottom,
      'data-top-bottom-scroll': expected.both
    })
  })
})

// Select / Autocomplete 的列表外层带 offset 15 (v2 同): 离端点不到 15px 时这一侧不算有内容
describe('scrollOverflowAttrs 的 offset', () => {
  it.each([
    [
      '离顶端 10px',
      [10, 100, 300],
      { top: 'false', bottom: 'true', both: null }
    ],
    ['离顶端 20px', [20, 100, 300], { top: null, bottom: null, both: 'true' }],
    [
      '离底端 10px',
      [190, 100, 300],
      { top: 'true', bottom: 'false', both: null }
    ]
  ] as const)('%s', (_, [scrollTop, clientHeight, scrollHeight], expected) => {
    expect(
      scrollOverflowAttrs(scrollTop, clientHeight, scrollHeight, 15)
    ).toEqual({
      'data-top-scroll': expected.top,
      'data-bottom-scroll': expected.bottom,
      'data-top-bottom-scroll': expected.both
    })
  })
})

describe('ScrollShadow 的服务端标记', () => {
  it('不带滚动位置的属性 (挂载之后才写), 竖向标记与 40px 的遮罩尺寸照 v2', () => {
    const markup = renderToStaticMarkup(
      createElement(ScrollShadow, { className: 'max-h-[400px]' }, 'kun')
    )
    expect(markup).toMatch(
      /^<div class="[^"]* max-h-\[400px\]" data-orientation="vertical" style="--scroll-shadow-size:40px">kun<\/div>$/
    )
    expect(markup).not.toMatch(/data-[a-z-]+-scroll/)
  })
})
