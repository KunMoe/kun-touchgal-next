import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Button } from '@heroui/button'
import { describe, expect, it } from 'vitest'
import { KunButton } from '../Button'
import type { KunButtonProps } from '../Button'

// isPending 的契约靠 HeroUI 2.8.1 的属性合并顺序实现 (见 Button.tsx 的注释)。升级或改了实现
// 之后这里变红, 先判断新的写法是否还满足「在途可聚焦、状态禁用落原生 disabled」, 不要放宽断言
const render = (props: KunButtonProps, children = '提交') =>
  renderToStaticMarkup(createElement(KunButton, props, children))

const openTag = (html: string) => html.slice(0, html.indexOf('>') + 1)

describe('KunButton 的 isPending 契约', () => {
  it('在途: 没有原生 disabled, 带 aria-disabled 与 aria-busy, 显示中文名的 spinner', () => {
    const html = render({ isPending: true })
    const tag = openTag(html)

    expect(tag).not.toMatch(/\sdisabled=""/)
    expect(tag).toContain('aria-disabled="true"')
    expect(tag).toContain('aria-busy="true"')
    expect(tag).toContain('data-loading="true"')
    expect(tag).toContain('data-disabled="true"')
    expect(html).toContain('aria-label="加载中"')
    expect(html).not.toContain('Loading')
    expect(html).toContain('提交')
  })

  it('状态禁用: 落成原生 disabled, 没有 aria-busy 与 spinner', () => {
    const html = render({ isDisabled: true })
    const tag = openTag(html)

    expect(tag).toMatch(/\sdisabled=""/)
    expect(tag).not.toContain('aria-busy')
    expect(html).not.toContain('加载中')
  })

  it('两者同真按 isDisabled 处理: 原生 disabled, 仍显示 spinner', () => {
    const html = render({ isPending: true, isDisabled: true })
    const tag = openTag(html)

    expect(tag).toMatch(/\sdisabled=""/)
    expect(tag).not.toContain('aria-busy')
    expect(html).toContain('aria-label="加载中"')
  })

  it('空闲: 与 HeroUI 默认一致, 没有任何禁用标记', () => {
    const tag = openTag(render({}))

    expect(tag).not.toMatch(/\sdisabled=""/)
    expect(tag).not.toContain('aria-disabled')
    expect(tag).not.toContain('data-loading')
  })

  it('type=submit 的在途按钮保留 type, 不带原生 disabled', () => {
    const tag = openTag(render({ type: 'submit', isPending: true }))

    expect(tag).toContain('type="submit"')
    expect(tag).not.toMatch(/\sdisabled=""/)
  })

  it('isIconOnly 在途时 spinner 顶替图标, 调用方的 aria-label 保留', () => {
    const html = render(
      { isIconOnly: true, isPending: true, 'aria-label': '下一页' },
      '>'
    )

    expect(openTag(html)).toContain('aria-label="下一页"')
    expect(html).toContain('aria-label="加载中"')
    expect(html).not.toContain('>></button>')
  })

  it('spinner={null} 时在途不画 spinner, 只保留可聚焦的在途语义', () => {
    const html = render({ isPending: true, spinner: null })

    expect(html).not.toContain('加载中')
    expect(openTag(html)).toContain('aria-busy="true"')
    expect(html).toContain('提交')
  })

  it.each(['sm', 'md', 'lg'] as const)(
    'size=%s 的 spinner 与 HeroUI 默认的只差读屏名',
    (size) => {
      const spinnerOf = (html: string) =>
        html.slice(html.indexOf('<div aria-label='), html.indexOf('提交'))
      const ours = spinnerOf(render({ isPending: true, size }))
      const heroui = spinnerOf(
        renderToStaticMarkup(
          createElement(Button, { isLoading: true, size }, '提交')
        )
      )

      expect(ours).toContain('aria-label="加载中"')
      expect(ours.replace('加载中', 'Loading')).toBe(heroui)
    }
  )

  it('类型上不收 isLoading、disabled 与 onClick', () => {
    // @ts-expect-error 在途状态只写 isPending
    const loading: KunButtonProps = { isLoading: true }
    // @ts-expect-error 禁用只写 isDisabled
    const disabled: KunButtonProps = { disabled: true }
    // @ts-expect-error 在途时 onClick 仍会被键盘与读屏触发, 只用 onPress
    const click: KunButtonProps = { onClick: () => undefined }
    expect([loading, disabled, click]).toHaveLength(3)
  })
})
