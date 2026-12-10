import NextLink from 'next/link'
import { createElement, isValidElement } from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Link } from '../Link'
import type { LinkProps } from '../Link'

// Link 没有 hook, 直接调用拿到它返回的元素, 断言属性映射 (站内 / 站外 / 禁用 / onPress)。
// 默认值照 v2 今天的行为: 站内地址经 next/link 且不预取 (v2 靠 HeroUIProvider 的 navigate 跳转)
type AnchorProps = Record<string, unknown>
const linkOf = (props: LinkProps) => {
  const element = Link(props) as ReactElement<AnchorProps>
  expect(isValidElement(element)).toBe(true)
  return element
}
const html = (props: LinkProps) =>
  renderToStaticMarkup(createElement(Link, props, 'kun'))

// 站内与否按本站的部署源判 (kunSiteOrigin: 单测里 NODE_ENV 是 test, 取 PROD)
const SITE = 'https://www.kun.test'
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD', SITE)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('Link 的去向', () => {
  it('站内地址经 next/link, 默认不预取, 写了 prefetch 原样传', () => {
    expect(linkOf({ href: '/doc' }).type).toBe(NextLink)
    expect(linkOf({ href: '/doc' }).props.prefetch).toBe(false)
    expect(linkOf({ href: '/doc', prefetch: true }).props.prefetch).toBe(true)
  })

  // 与 v2 的 shouldClientNavigate 同一判据: 解析之后与本站同源就是站内
  it.each(['/doc', '?page=2', '#a', `${SITE}/x`])(
    '%s 与本站同源: 经 next/link, 地址原样传',
    (href) => {
      const element = linkOf({ href })
      expect(element.type).toBe(NextLink)
      expect(element.props.href).toBe(href)
      expect(element.props.prefetch).toBe(false)
    }
  )

  it.each([
    'https://example.com/x',
    '//example.com',
    // 以 "/" 开头又不是 "//", 浏览器把反斜杠当斜杠, 解析到 example.com
    '/\\example.com',
    'mailto:a@b',
    // 解析不了
    'http://[',
    undefined
  ])('%s 不是站内地址: 原生 <a>, 不预取也不补 target', (href) => {
    const element = linkOf({ href })
    expect(element.type).toBe('a')
    expect(element.props.href).toBe(href)
    expect(element.props.target).toBeUndefined()
    expect(element.props.prefetch).toBeUndefined()
  })

  it('isExternal 一律原生 <a> 并补 target / rel, 调用方写了的不覆盖', () => {
    const external = linkOf({ href: '/doc', isExternal: true })
    expect(external.type).toBe('a')
    expect(external.props.target).toBe('_blank')
    expect(external.props.rel).toBe('noopener noreferrer')

    const own = linkOf({
      href: 'https://example.com',
      isExternal: true,
      target: '_self',
      rel: 'nofollow'
    })
    expect(own.props.target).toBe('_self')
    expect(own.props.rel).toBe('nofollow')
  })
})

describe('Link 的属性', () => {
  it('onPress 落成 onClick (原生链接上回车也派发 click)', () => {
    const onPress = () => undefined
    expect(linkOf({ href: '/doc', onPress }).props.onClick).toBe(onPress)
  })

  it.each(['https://example.com', '/doc', undefined])(
    'isDisabled (%s): 不带 href 的原生 <a>, role="link" + aria-disabled, 不接 onPress',
    (href) => {
      const onPress = () => undefined
      const element = linkOf({ href, isDisabled: true, onPress })
      expect(element.type).toBe('a')
      expect(element.props.onClick).toBeUndefined()
      const markup = html({ href, isDisabled: true })
      expect(markup).not.toContain('href=')
      expect(markup).not.toContain('tabindex')
      expect(markup).toContain('role="link"')
      expect(markup).toContain('aria-disabled="true"')
      expect(markup).toContain('data-disabled="true"')
    }
  )

  it('可用的链接不带 v2 的 role="link" / tabindex, 不认识的属性 (触发器克隆上来的) 落在 <a> 上', () => {
    const markup = renderToStaticMarkup(
      createElement(
        Link,
        {
          href: '/doc',
          'aria-label': 'kun',
          'data-slot': 'trigger'
        } as LinkProps,
        'kun'
      )
    )
    expect(markup).toMatch(/^<a [^>]*href="\/doc"/)
    expect(markup).not.toContain('role=')
    expect(markup).not.toContain('tabindex')
    expect(markup).toContain('aria-label="kun"')
    expect(markup).toContain('data-slot="trigger"')
  })

  it('showAnchorIcon 在文字后面补图标', () => {
    expect(html({ href: '/doc', showAnchorIcon: true })).toMatch(
      /kun<svg [^>]*aria-hidden="true"/
    )
  })
})
