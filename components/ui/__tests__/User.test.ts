import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Avatar } from '../Avatar'
import { User } from '../User'
import type { UserProps } from '../User'

// 服务端渲染出来的 User: 根元素恒为 tabindex="-1" 的 div (照 v2), 头像经同目录的 Avatar 渲染
const html = (props: UserProps) =>
  renderToStaticMarkup(createElement(User, props))
const src = 'https://example.com/avatar.webp'

describe('User 的服务端标记', () => {
  it('根元素是 tabindex="-1" 的 div, 名字与描述各在一个 span 里、名字在前', () => {
    const markup = html({ name: 'kun', description: '萌萌点 1' })
    expect(markup).toMatch(/^(<link [^>]*>)?<div tabindex="-1" class="[^"]*">/)
    expect(markup).toMatch(
      /<span class="[^"]*">kun<\/span><span class="[^"]*">萌萌点 1<\/span><\/div><\/div>$/
    )
  })

  it('没有描述时照 v2 仍渲染一个空的描述 span', () => {
    expect(html({ name: 'kun' })).toMatch(
      /kun<\/span><span class="[^"]*"><\/span><\/div><\/div>$/
    )
  })

  // v2 Tooltip 克隆触发器时塞进来的 tabIndex 与 aria-describedby 都要落到根元素上, 盖过默认的 -1
  // (KunUser 的 User 因此可以 Tab 到); 属性类型里没有它们, 所以这里绕过类型传
  it('展开进来的 tabIndex 盖过默认值, 其余属性落在根元素上', () => {
    const markup = html({
      name: 'kun',
      tabIndex: 0,
      'aria-describedby': 'tip'
    } as UserProps)
    expect(markup).toMatch(/^(<link [^>]*>)?<div tabindex="0" /)
    expect(markup).toMatch(/^(<link [^>]*>)?<div [^>]*aria-describedby="tip"/)
  })

  it('头像与直接用 Avatar 渲染的标记相同, classNames.base 与 className 一起并进头像根元素', () => {
    const avatarProps = {
      src,
      name: 'kun',
      alt: 'kun',
      isBordered: true,
      color: 'primary',
      radius: 'none',
      showFallback: true,
      className: 'shrink-0',
      classNames: { base: 'size-12' }
    } as const
    const { classNames, ...rest } = avatarProps
    const expected = renderToStaticMarkup(
      createElement(Avatar, {
        ...rest,
        className: `${classNames.base} ${rest.className}`
      })
    )
    // React 19 为服务端渲染的 <img> 补的 preload 链接排在整段最前面, 比较头像本身时去掉
    const strip = (markup: string) => markup.replace(/^<link [^>]*>/, '')
    expect(html({ name: 'kun', avatarProps })).toContain(strip(expected))
  })

  it('没有 avatarProps 时头像显示占位图标 (v2 不替头像补 name)', () => {
    expect(html({ name: 'kun' })).toMatch(/role="img"><svg /)
  })

  it('根元素的 className 并在 v2 的类名之后', () => {
    const markup = html({ name: 'kun', className: 'cursor-pointer' })
    expect(markup).toMatch(/^<div tabindex="-1" class="[^"]*\bcursor-pointer"/)
  })
})

// 只编译、不执行: 没实现的 v2 属性写了过不了 tsc
export const userRejectsUnsupported: UserProps[] = [
  // @ts-expect-error isFocusable 没有调用点
  { name: 'kun', isFocusable: true },
  // @ts-expect-error classNames 没有调用点
  { name: 'kun', classNames: { name: 'font-bold' } },
  // @ts-expect-error 头像的 classNames 只收 base
  { name: 'kun', avatarProps: { classNames: { img: 'opacity-90' } } }
]
