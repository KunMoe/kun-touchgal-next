import { describe, expect, it } from 'vitest'
import { resolveKunLinkNavigation } from '~/utils/kunLinkNavigation'
import type { KunLinkPolicy } from '~/utils/kunLinkNavigation'

// 外链去向的唯一判定。期望值是抽出这个函数之前两份实现 (KunExternalLink 的渲染期计算、
// 富文本事件委托里的 getExternalLinkNavigation) 的共同行为: 抽取当时在 1350 格的生成矩阵上
// 逐格比过, 这里留下有代表性的格子

const on = (...excludedDomains: string[]): KunLinkPolicy => ({
  enableRedirect: true,
  excludedDomains
})
const off = (...excludedDomains: string[]): KunLinkPolicy => ({
  enableRedirect: false,
  excludedDomains
})

const viaRedirect = (href: string) => ({
  href: `/redirect?url=${encodeURIComponent(href)}`,
  openInNewTab: false
})
const direct = (href: string) => ({ href, openInNewTab: false })
const newTab = (href: string) => ({ href, openInNewTab: true })

describe('带主机的 http(s) 地址', () => {
  it.each([
    'https://example.com/a?b=1&c=2#d',
    'http://example.com',
    '//cdn.example.com/x',
    'https://user:pass@example.com:8443/x'
  ])('开着跳转页时 %s 经 /redirect, 留在当前标签', (href) => {
    expect(resolveKunLinkNavigation(href, on())).toEqual(viaRedirect(href))
  })

  it.each([
    'https://example.com/a?b=1&c=2#d',
    'http://example.com',
    '//cdn.example.com/x'
  ])('关掉跳转页时 %s 原样在新标签打开', (href) => {
    expect(resolveKunLinkNavigation(href, off())).toEqual(newTab(href))
  })

  it('协议名归一成小写, 其余部分不动', () => {
    expect(resolveKunLinkNavigation('HTTPS://Example.COM/Path', on())).toEqual(
      viaRedirect('https://Example.COM/Path')
    )
  })

  it('首尾空白先去掉', () => {
    expect(
      resolveKunLinkNavigation('  https://example.com/pad  ', on())
    ).toEqual(viaRedirect('https://example.com/pad'))
  })

  // 不经跳转页的几条路上, 交出去的同样是整理过的地址, 排除域名也按整理过的地址判
  it('不经跳转页时给出的也是整理过的地址', () => {
    expect(
      resolveKunLinkNavigation('  HTTPS://example.com/pad  ', off())
    ).toEqual(newTab('https://example.com/pad'))
    expect(
      resolveKunLinkNavigation('  HTTPS://example.com/pad  ', on('example.com'))
    ).toEqual(direct('https://example.com/pad'))
  })

  // 判的是「有没有 http(s) 协议」, 不解析成 URL 再看主机: 写坏的地址照样送去跳转页,
  // 由跳转页自己的校验拒绝
  it.each(['http:example.com', 'https:/example.com', 'https://'])(
    '%s 没写对也当外链处理',
    (href) => {
      expect(resolveKunLinkNavigation(href, on())).toEqual(viaRedirect(href))
      expect(resolveKunLinkNavigation(href, off())).toEqual(newTab(href))
    }
  )
})

describe('排除域名', () => {
  it('命中的域名不经跳转页, 也不另开标签', () => {
    expect(
      resolveKunLinkNavigation('https://example.com/x', on('example.com'))
    ).toEqual(direct('https://example.com/x'))
  })

  it('子域名跟着命中, 只是后缀相同的别的域名不命中', () => {
    const policy = on('example.com')
    expect(
      resolveKunLinkNavigation('https://sub.example.com/x', policy)
    ).toEqual(direct('https://sub.example.com/x'))
    expect(
      resolveKunLinkNavigation('https://notexample.com/x', policy)
    ).toEqual(viaRedirect('https://notexample.com/x'))
    expect(
      resolveKunLinkNavigation('https://example.com.evil.test/x', policy)
    ).toEqual(viaRedirect('https://example.com.evil.test/x'))
  })

  it.each([
    'EXAMPLE.com',
    'https://example.com/some/path',
    '.example.com',
    '  example.com  '
  ])('设置里写成 %s 也认', (domain) => {
    expect(
      resolveKunLinkNavigation('https://example.com/x', on(domain))
    ).toEqual(direct('https://example.com/x'))
  })

  it('空的条目不命中任何域名', () => {
    expect(
      resolveKunLinkNavigation('https://example.com/x', on('', '  '))
    ).toEqual(viaRedirect('https://example.com/x'))
  })

  it('协议相对地址按它的主机判', () => {
    expect(
      resolveKunLinkNavigation('//cdn.example.com/x', on('example.com'))
    ).toEqual(direct('//cdn.example.com/x'))
  })

  // 排除只免掉跳转页; 开不开新标签只看跳转页的开关
  it('关掉跳转页时命中的域名同样在新标签打开', () => {
    expect(
      resolveKunLinkNavigation('https://example.com/x', off('example.com'))
    ).toEqual(newTab('https://example.com/x'))
  })

  // 旧版本留在 localStorage 里的 user 可能没有这一项
  it('设置里缺 excludedDomains 时按没有排除处理', () => {
    const policy = { enableRedirect: true } as unknown as KunLinkPolicy
    expect(resolveKunLinkNavigation('https://example.com/x', policy)).toEqual(
      viaRedirect('https://example.com/x')
    )
  })
})

describe('不是站外网页的地址原样保留', () => {
  it.each([
    '/doc/about',
    '/redirect?url=https%3A%2F%2Fexample.com',
    'relative/path',
    '?q=1',
    '#user-content-fn-1',
    '#',
    'mailto:a@example.com',
    'magnet:?xt=urn:btih:abc',
    'ed2k://|file|a|1|h|/',
    'thunder://QUFodHRwOi8vYS5leGFtcGxlL2EucmFyWlo=',
    'irc://irc.example.com/chan',
    'xmpp:a@example.com'
  ])('%s 不经跳转页, 两种设置下都留在当前标签', (href) => {
    expect(resolveKunLinkNavigation(href, on())).toEqual(direct(href))
    expect(resolveKunLinkNavigation(href, off())).toEqual(direct(href))
  })

  // 已知的缺口 (09-03 评审的 render-3), 抽函数时原样保留: 判定不把地址解析成 URL, 反斜杠写法
  // 被当成站内相对路径, 而浏览器会把它解析到别的主机。修它只需要改这个函数
  it.each(['/\\evil.example.com', '\\\\evil.example.com'])(
    '%s 被当成站内路径',
    (href) => {
      expect(resolveKunLinkNavigation(href, on())).toEqual(direct(href))
    }
  )
})

describe('不可用的地址', () => {
  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:x',
    'ftp://example.com/a',
    'file:///etc/passwd',
    'blob:https://example.com/uuid',
    'x:y',
    '',
    '   ',
    '\u0000',
    'https://example.com/\u0007bell'
  ])('%j 返回 null', (href) => {
    expect(resolveKunLinkNavigation(href, on())).toBeNull()
    expect(resolveKunLinkNavigation(href, off())).toBeNull()
  })
})
