import { readFileSync } from 'fs'
import { join } from 'path'
import { createElement } from 'react'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  Navbar,
  NavbarBrand,
  NavbarContent,
  NavbarItem,
  NavbarMenu,
  NavbarMenuItem,
  NavbarMenuToggle
} from '../Navbar'
import { v2Slots } from '../v2/engine'
import { v2Navbar } from '../v2/navbar.gen'

const SLOTS = v2Slots(v2Navbar, {})

const classesOf = (markup: string, tag: string) =>
  markup.match(new RegExp(`<${tag}[^>]* class="([^"]*)"`))![1].split(' ')

// 照 TopBar 的接法: 受控、xl、wrapper 的左右内边距
const renderBar = (isMenuOpen: boolean, children: ReactNode = null) =>
  renderToStaticMarkup(
    createElement(
      Navbar,
      {
        maxWidth: 'xl',
        isMenuOpen,
        onMenuOpenChange: () => undefined,
        classNames: { wrapper: 'px-3 sm:px-6' }
      },
      children
    )
  )

describe('Navbar 根', () => {
  it('nav > header, 行内写 --navbar-height: 4rem; 关着时不带 data-menu-open', () => {
    const markup = renderBar(false, 'kun')
    expect(markup).toMatch(
      /^<nav class="[^"]*" style="--navbar-height:4rem"><header class="[^"]*">kun<\/header><\/nav>$/
    )
  })

  it('header 并入 classNames.wrapper: 表里的 px-6 被调用点的写法顶掉, xl 给出 1280px 上限', () => {
    const wrapper = classesOf(renderBar(false), 'header')
    expect(wrapper).toContain('px-3')
    expect(wrapper).toContain('sm:px-6')
    expect(wrapper).not.toContain('px-6')
    expect(wrapper).toContain('max-w-[1280px]')
  })

  it('开着时 nav 与 header 都带 data-menu-open="true" (表里 base 的 border-none 靠它)', () => {
    const markup = renderBar(true)
    expect(markup).toContain('<nav class="')
    expect(markup.match(/data-menu-open="true"/g)).toHaveLength(2)
  })

  it('菜单在服务端不出, 开着也不出 (同 v2: Overlay 在服务端返回 null)', () => {
    const menu = createElement(
      NavbarMenu,
      null,
      createElement(NavbarMenuItem, null, '首页')
    )
    expect(renderBar(true, menu)).not.toContain('<ul')
    expect(renderBar(false, menu)).not.toContain('<ul')
  })
})

describe('NavbarMenuToggle', () => {
  it('关着: type=button, aria-expanded false; 菜单不在 DOM 里, 不写 aria-controls', () => {
    const markup = renderBar(false, createElement(NavbarMenuToggle))
    const button = markup.match(/<button[^>]*>/)![0]
    expect(button).toContain(`class="${SLOTS.toggle}"`)
    expect(button).toContain('type="button"')
    expect(button).toContain('aria-expanded="false"')
    expect(button).not.toContain('aria-controls')
    expect(button).not.toContain('aria-pressed')
    expect(button).not.toContain('data-open')
    // 图标的类名里有 content-[''], 引号在标记里被转义
    const icon = SLOTS.toggleIcon.replaceAll("'", '&#x27;')
    expect(markup).toContain(
      `<span class="${SLOTS.srOnly}">导航菜单</span><span class="${icon}"></span></button>`
    )
  })

  it('开着: aria-expanded true、aria-controls 与 data-open (两道横线转成叉靠它), 读屏文字不变', () => {
    const markup = renderBar(true, createElement(NavbarMenuToggle))
    expect(markup).toContain('aria-expanded="true"')
    expect(markup).toMatch(/<button[^>]* aria-controls="[^"]+"/)
    expect(markup).toMatch(/<button[^>]* data-open="true"/)
    // 状态由 aria-expanded 说, 文字跟着变的话读屏会念两遍
    expect(markup).toContain('>导航菜单</span>')
  })

  it('不在 Navbar 里用直接报错 (同 v2 的 strict context)', () => {
    expect(() => renderToStaticMarkup(createElement(NavbarMenuToggle))).toThrow(
      '只能放在 Navbar 里'
    )
  })
})

// 菜单打开时的背景隔离用 react-aria 没写进文档的 ariaHideOutside (NavbarClient.tsx)。没有 DOM 测试层,
// 读产物源码钉住依赖的几点; 只有升级 react-aria 时才会变红, 那时对照新源码并在浏览器里重走菜单的冒烟
describe('背景隔离依赖的 ariaHideOutside', () => {
  const read = (file: string) =>
    readFileSync(
      join(process.cwd(), 'node_modules/react-aria/dist', file),
      'utf8'
    )
  const source = read('private/overlays/ariaHideOutside.mjs')

  it('与弹窗 (useModalOverlay) 用的是同一个模块: 隐藏计数共用一份', () => {
    expect(read('exports/private/overlays/ariaHideOutside.mjs')).toContain(
      'from "../../../private/overlays/ariaHideOutside.mjs"'
    )
    expect(read('private/overlays/useModalOverlay.mjs')).toMatch(
      /ariaHideOutside as [^}]*\} from "\.\/ariaHideOutside\.mjs"/
    )
  })

  it('收 root (只管顶栏所在的容器) 与 shouldUseInert, 放过登记了 top-layer 的 toast', () => {
    expect(source).toContain('let root = opts?.root ?? document.body')
    expect(source).toMatch(/observer\.observe\(root, \{/)
    expect(source).toMatch(/shouldUseInert = opts\?\.shouldUseInert &&/)
    expect(source).toMatch(
      /querySelectorAll\('\[data-live-announcer\], \[data-react-aria-top-layer\]'\)\)\s*visibleNodes\.add/
    )
  })
})

describe('不需要菜单状态的几个零件 (纯元素)', () => {
  it('NavbarContent 缺省是 ul、data-justify="start"; 调用点的 hidden / gap-3 顶掉表里的 flex / gap-4', () => {
    const markup = renderToStaticMarkup(
      createElement(NavbarContent, { className: 'hidden gap-3 sm:flex' }, 'x')
    )
    expect(markup).toMatch(/^<ul class="[^"]*" data-justify="start">x<\/ul>$/)
    const classes = classesOf(markup, 'ul')
    expect(classes).toEqual(
      expect.arrayContaining(['hidden', 'gap-3', 'sm:flex'])
    )
    expect(classes).not.toContain('flex')
    expect(classes).not.toContain('gap-4')
  })

  it('NavbarContent as="div" 换元素, justify="end"', () => {
    expect(
      renderToStaticMarkup(
        createElement(NavbarContent, { as: 'div', justify: 'end' }, 'x')
      )
    ).toBe(`<div class="${SLOTS.content}" data-justify="end">x</div>`)
  })

  it('NavbarItem 是 li, 只在 isActive 时写 data-active', () => {
    expect(
      renderToStaticMarkup(createElement(NavbarItem, { isActive: true }, 'x'))
    ).toBe(`<li class="${SLOTS.item}" data-active="true">x</li>`)
    expect(
      renderToStaticMarkup(createElement(NavbarItem, { isActive: false }, 'x'))
    ).toBe(`<li class="${SLOTS.item}">x</li>`)
  })

  it('NavbarBrand 是 div, 调用点的 hidden 顶掉表里的 flex', () => {
    const markup = renderToStaticMarkup(
      createElement(NavbarBrand, { className: 'hidden sm:flex' }, 'x')
    )
    const classes = classesOf(markup, 'div')
    expect(classes).toEqual(expect.arrayContaining(['hidden', 'sm:flex']))
    expect(classes).not.toContain('flex')
  })

  it('NavbarMenuItem 是 li, 不写 v2 那个没有类读它的 data-open', () => {
    expect(renderToStaticMarkup(createElement(NavbarMenuItem, null, 'x'))).toBe(
      `<li class="${SLOTS.menuItem}">x</li>`
    )
  })
})

// 只编译、不执行: 没实现的 v2 属性过不了 tsc (不收下再忽略)。直接调用而不经 createElement:
// createElement 会从第二个参数反推属性类型, 不收属性的开关在那里查不出多写的属性
const menuOpen = { isMenuOpen: false, onMenuOpenChange: () => undefined }
export const navbarRejectsUnsupportedProps = () => [
  // @ts-expect-error 只做受控: isMenuOpen 与 onMenuOpenChange 必填
  Navbar({ maxWidth: 'xl' }),
  // @ts-expect-error 没用到的隐藏顶栏
  Navbar({ ...menuOpen, shouldHideOnScroll: true }),
  // @ts-expect-error 只收用到的 xl
  Navbar({ ...menuOpen, maxWidth: 'lg' }),
  // @ts-expect-error 只有 wrapper 的槽位覆盖
  Navbar({ ...menuOpen, classNames: { base: 'x' } }),
  // @ts-expect-error 只收用到的 start / end
  NavbarContent({ justify: 'center' }),
  // @ts-expect-error 开关不收属性 (v2 的 srOnlyText、icon 等)
  NavbarMenuToggle({ srOnlyText: 'x' }),
  // @ts-expect-error 菜单项没用到 isActive
  NavbarMenuItem({ isActive: true })
]
