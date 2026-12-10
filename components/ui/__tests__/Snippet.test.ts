import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CopyLinearIcon } from '../icons'
import { Snippet } from '../Snippet'
import { v2Slots } from '../v2/engine'
import { v2SnippetRac } from '../v2/snippet.gen'
import type { SnippetProps } from '../Snippet'

// 服务端渲染出来的 Snippet (复制之后的状态与提示要浏览器, 在 P6b 的 CDP 检查里对照过 v2)
const html = (props: Omit<SnippetProps, 'symbol'>) =>
  renderToStaticMarkup(createElement(Snippet, { symbol: '', ...props }))

const slotsOf = (props: Pick<SnippetProps, 'color' | 'size'> = {}) =>
  v2Slots(v2SnippetRac, {
    variant: 'flat',
    ...props,
    disableAnimation: false
  })

const buttonTag = (markup: string) => /<button [^>]*>/.exec(markup)![0]

describe('Snippet 的服务端标记', () => {
  it('pre 里先是空的符号 span、再是内容, 之后是复制钮', () => {
    const markup = html({ children: 'npm i kun' })
    expect(markup).toMatch(
      /^<div class="[^"]*"><pre class="[^"]*"><span class="[^"]*"><\/span>npm i kun<\/pre><button /
    )
  })

  it('复制钮的读屏名是中文 (v2 的英文默认值不沿用), 还没复制时没有 data-copied', () => {
    const tag = buttonTag(html({ children: 'kun' }))
    expect(tag).toContain('aria-label="复制到剪贴板"')
    expect(tag).not.toContain('data-copied')
    expect(tag).not.toMatch(/\sdisabled=""/)
  })

  it('disableCopy: 复制钮落成原生 disabled', () => {
    expect(buttonTag(html({ children: 'kun', disableCopy: true }))).toMatch(
      /\sdisabled=""/
    )
  })

  it('各槽位的类名取自 v2 的表 (按颜色与尺寸), 根元素并上调用方的 className', () => {
    const slots = slotsOf({ color: 'danger', size: 'lg' })
    const markup = html({
      children: 'kun',
      color: 'danger',
      size: 'lg',
      className: 'w-full'
    })
    expect(markup).toContain(`<div class="${slots.base} w-full">`)
    expect(markup).toContain(`<pre class="${slots.pre}">`)
    expect(markup).toContain(`<span class="${slots.symbol}"></span>`)
    expect(buttonTag(markup)).toContain(slots.copyButton)
  })

  it('没有 copyIcon 时用 v2 的复制图标; 传了就克隆它并换上复制图标槽位的类名', () => {
    const slots = slotsOf({ color: 'primary' })
    const fallback = renderToStaticMarkup(
      createElement(CopyLinearIcon, { className: slots.copyIcon })
    )
    expect(html({ children: 'kun', color: 'primary' })).toContain(fallback)

    const custom = html({
      children: 'kun',
      color: 'primary',
      copyIcon: createElement('svg', { 'data-kun': '', className: 'size-4' })
    })
    expect(custom).toContain(`<svg data-kun="" class="${slots.copyIcon}">`)
    expect(custom).not.toContain(fallback)
  })
})

// 只编译、不执行: 没实现的 v2 属性写了过不了 tsc
export const snippetRejectsUnsupported: SnippetProps[] = [
  // @ts-expect-error 提示符只有 ""
  { children: 'kun', symbol: '$' },
  // @ts-expect-error 符号必填 (v2 默认的 "$" 不实现)
  { children: 'kun' },
  // @ts-expect-error variant 只有 flat
  { children: 'kun', symbol: '', variant: 'bordered' },
  // @ts-expect-error hideCopyButton 没有调用点
  { children: 'kun', symbol: '', hideCopyButton: true }
]
