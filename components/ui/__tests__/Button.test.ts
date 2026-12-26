import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { KunButton } from '../Button'
import { KunLinkButton } from '../LinkButton'
import { kunSpinnerSlots } from '../Spinner'
import type { KunSubmitButtonProps } from '~/components/kun/form/KunForm'
import type { KunButtonProps } from '../Button'

// isPending 的契约: 在途可聚焦 (aria-disabled, 不落原生 disabled)、状态禁用落原生 disabled、
// 两者同真按 isDisabled 处理。实现靠 react-aria-components 的 Button (见 Button.tsx 的注释),
// 升级它或改了实现之后这里变红, 先判断新的写法是否还满足这几条, 不要放宽断言
const render = (props: KunButtonProps, children = '提交') =>
  renderToStaticMarkup(createElement(KunButton, props, children))

const openTag = (html: string) => html.slice(0, html.indexOf('>') + 1)

const classOf = (tag: string) => / class="([^"]*)"/.exec(tag)?.[1] ?? ''

describe('KunButton 的 isPending 契约', () => {
  it('在途: 没有原生 disabled, 带 aria-disabled、data-pending 与 aria-busy, 显示中文名的进度指示', () => {
    const html = render({ isPending: true })
    const tag = openTag(html)

    expect(tag).not.toMatch(/\sdisabled=""/)
    expect(tag).toContain('aria-disabled="true"')
    expect(tag).toContain('data-pending="true"')
    expect(tag).toContain('aria-busy="true"')
    // v2 取类名时把在途并进禁用: 在途的外观与禁用相同
    expect(classOf(tag)).toBe(classOf(openTag(render({ isDisabled: true }))))
    expect(classOf(tag)).not.toBe(classOf(openTag(render({}))))
    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-label="加载中"')
    expect(html).not.toContain('Loading')
    expect(html).toContain('提交')
  })

  it('状态禁用: 落成原生 disabled, 没有 aria-busy 与进度指示', () => {
    const html = render({ isDisabled: true })
    const tag = openTag(html)

    expect(tag).toMatch(/\sdisabled=""/)
    expect(tag).toContain('data-disabled="true"')
    expect(tag).not.toContain('aria-busy')
    expect(html).not.toContain('加载中')
  })

  it('两者同真按 isDisabled 处理: 原生 disabled, 不进在途状态, 仍显示进度指示', () => {
    const html = render({ isPending: true, isDisabled: true })
    const tag = openTag(html)

    expect(tag).toMatch(/\sdisabled=""/)
    expect(tag).not.toContain('aria-busy')
    expect(tag).not.toContain('data-pending')
    expect(html).toContain('aria-label="加载中"')
  })

  it('空闲: 没有任何禁用与在途标记', () => {
    const tag = openTag(render({}))

    expect(tag).not.toMatch(/\sdisabled=""/)
    expect(tag).not.toContain('aria-disabled')
    expect(tag).not.toContain('data-pending')
    expect(tag).not.toContain('aria-busy')
  })

  it('type=submit 的在途按钮换成 type=button (隐式提交发不出去), 不带原生 disabled', () => {
    expect(openTag(render({ type: 'submit' }))).toContain('type="submit"')

    const tag = openTag(render({ type: 'submit', isPending: true }))
    expect(tag).toContain('type="button"')
    expect(tag).not.toMatch(/\sdisabled=""/)
  })

  it('isIconOnly 在途时进度指示顶替图标, 可及名是「调用方的 aria-label + 加载中」', () => {
    const html = render(
      { isIconOnly: true, isPending: true, 'aria-label': '下一页' },
      '图标'
    )
    const tag = openTag(html)
    const buttonId = / id="([^"]+)"/.exec(tag)?.[1]
    const progressId = /<div id="([^"]+)"[^>]* role="progressbar"/.exec(
      html
    )?.[1]

    expect(tag).toContain('aria-label="下一页"')
    expect(buttonId).toBeTruthy()
    expect(progressId).toBeTruthy()
    expect(tag).toContain(`aria-labelledby="${buttonId} ${progressId}"`)
    expect(html).toContain('aria-label="加载中"')
    expect(html).not.toContain('图标')
  })

  it('spinner={null} 时在途不画进度指示, 只保留可聚焦的在途语义', () => {
    const html = render({ isPending: true, spinner: null })

    expect(html).not.toContain('加载中')
    expect(openTag(html)).toContain('aria-busy="true"')
    expect(html).toContain('提交')
  })

  // 按钮尺寸到 spinner 尺寸的映射与 HeroUI 2.8.1 的 use-button 相同, 颜色跟随文字 (current)
  it.each([
    ['sm', 'sm'],
    ['md', 'sm'],
    ['lg', 'md']
  ] as const)(
    'size=%s 的进度指示是 %s 号、current 色的 spinner',
    (size, spinner) => {
      const html = render({ isPending: true, size })
      const slots = kunSpinnerSlots({ color: 'current', size: spinner })

      expect(html).toContain(
        `<div class="${slots.wrapper}"><i class="${slots.circle1}"></i><i class="${slots.circle2}"></i></div>`
      )
      expect(html).toMatch(
        new RegExp(
          `<div id="[^"]+" class="${slots.base}"[^>]* role="progressbar">`
        )
      )
    }
  )

  it('title 与调用方写的 aria-busy 落到元素上 (RAC 自己不转这两个)', () => {
    expect(openTag(render({ title: '复制链接' }))).toContain('title="复制链接"')
    expect(openTag(render({ 'aria-busy': true }))).toContain('aria-busy="true"')
  })

  it('前后图标对读屏隐藏, 不是元素的不画', () => {
    const html = render({
      startContent: createElement('svg', { 'data-icon': 'start' }),
      endContent: ''
    })

    expect(html).toContain(
      '<svg data-icon="start" aria-hidden="true" focusable="false"></svg>提交</button>'
    )
  })

  it('类型上不收 isLoading、disabled、onClick 与 v2 才有的 as、disableRipple', () => {
    // @ts-expect-error 在途状态只写 isPending
    const loading: KunButtonProps = { isLoading: true }
    // @ts-expect-error 禁用只写 isDisabled
    const disabled: KunButtonProps = { disabled: true }
    // @ts-expect-error 按压只走 onPress (在途与禁用只挡得住它)
    const click: KunButtonProps = { onClick: () => undefined }
    // @ts-expect-error 长得像按钮的其他元素用 kunButtonClass
    const as: KunButtonProps = { as: 'span' }
    // @ts-expect-error 没有水波纹
    const ripple: KunButtonProps = { disableRipple: true }
    expect([loading, disabled, click, as, ripple]).toHaveLength(5)
  })

  it('类型上图标按钮必须带 aria-label (链接式按钮与提交按钮同样)', () => {
    type LinkButtonProps = Parameters<typeof KunLinkButton>[0]
    const iconOnly = true as boolean

    // @ts-expect-error 图标按钮要写 aria-label
    const unnamed: KunButtonProps = { isIconOnly: true }
    // @ts-expect-error 按条件只画图标的也要写
    const conditional: KunButtonProps = { isIconOnly: iconOnly }
    // @ts-expect-error 按条件给的名字可能是 undefined
    const maybe: KunButtonProps = {
      isIconOnly: true,
      'aria-label': iconOnly ? '搜索' : undefined
    }
    // @ts-expect-error title 不顶替 aria-label
    const titled: KunButtonProps = { isIconOnly: true, title: '搜索' }
    // @ts-expect-error 链接式图标按钮要写 aria-label
    const link: LinkButtonProps = { href: '/', isIconOnly: true }
    // @ts-expect-error 提交按钮的类型经过 Omit, 绑定不能丢
    const submit: KunSubmitButtonProps = { isIconOnly: true }
    expect([unnamed, conditional, maybe, titled, link, submit]).toHaveLength(6)

    const named: KunButtonProps[] = [
      {},
      { isIconOnly: false },
      { isIconOnly: true, 'aria-label': '搜索' },
      { isIconOnly: iconOnly, 'aria-label': '搜索' }
    ]
    const namedLinks: LinkButtonProps[] = [
      { href: '/' },
      { href: '/', isIconOnly: true, 'aria-label': '返回' }
    ]
    expect([...named, ...namedLinks]).toHaveLength(6)
  })
})

describe('KunLinkButton 的预取', () => {
  it('默认不预取, 指向静态页 (/doc) 的写 prefetch="auto" 原样传给 next/link', () => {
    expect(KunLinkButton({ href: '/galgame' }).props.prefetch).toBe(false)
    expect(
      KunLinkButton({ href: '/doc/a', prefetch: 'auto' }).props.prefetch
    ).toBe('auto')
  })
})
