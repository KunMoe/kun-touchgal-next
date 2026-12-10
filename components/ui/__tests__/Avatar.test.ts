import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Avatar } from '../Avatar'
import type { AvatarProps } from '../Avatar'

// 服务端渲染出来的头像 (水合之前): <img> 恒在 HTML 里、还没有 data-loaded; 回退内容照 v2 的推导
const html = (props: AvatarProps) =>
  renderToStaticMarkup(createElement(Avatar, props))
const src = 'https://example.com/avatar.webp'

describe('Avatar 的服务端标记', () => {
  it('有 src 时 <img> 在 HTML 里, 水合之前不带 data-loaded, alt 取 name', () => {
    const markup = html({ src, name: 'kun' })
    expect(markup).toMatch(/<img src="https:\/\/example\.com\/avatar\.webp"/)
    expect(markup).toContain('alt="kun"')
    expect(markup).not.toContain('data-loaded')
  })

  it('没有 name 时 alt 是 avatar', () => {
    expect(html({ src })).toContain('alt="avatar"')
  })

  it('默认是不可聚焦的 span, as="button" 是可聚焦的 button 且不写 type', () => {
    // React 19 给服务端渲染的 <img> 补一条 <link rel="preload">, 排在最前面 (v2 也一样)
    expect(html({ src })).toMatch(/^(<link [^>]*>)?<span tabindex="-1"/)
    const button = html({ src, as: 'button' })
    expect(button).toMatch(/^(<link [^>]*>)?<button tabindex="0"/)
    expect(button).not.toContain('type=')
  })
})

describe('Avatar 的回退内容', () => {
  it('没有 src: 有 name 显示缩写 (不超过 4 个字符原样, 否则取前 3 个)', () => {
    expect(html({ name: 'kun' })).toContain('role="img">kun</span>')
    expect(html({ name: 'abcd' })).toContain('>abcd</span>')
    expect(html({ name: 'abcdef' })).toContain('>abc</span>')
    expect(html({ name: 'kun' })).not.toContain('<img')
  })

  it('没有 src 也没有 name: 显示占位图标', () => {
    expect(html({})).toMatch(/role="img"><svg /)
  })

  it('有 src 且 showFallback: 水合之前回退内容与 <img> 都在 (照 v2)', () => {
    const markup = html({ src, name: 'K', showFallback: true })
    expect(markup).toContain('<img ')
    expect(markup).toContain('role="img">K</span>')
  })

  it('有 src 而没有 showFallback: 不渲染回退内容', () => {
    expect(html({ src, name: 'K' })).not.toContain('role="img"')
  })
})
