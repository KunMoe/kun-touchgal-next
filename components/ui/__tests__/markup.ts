import { createElement } from 'react'
import type { Attributes, FunctionComponent, ReactNode } from 'react'

// 服务端渲染标记的读法, 给 components/ui 的标记测试共用 (这里没有 DOM 测试层)

// children 按 react/no-children-prop 走 createElement 的第三个参数, 而 createElement 的类型要求
// 第二个参数里就带齐必填的 children: 把组件的类型收成「props 里没有 children」再交给它
export const withChildren = <P extends object>(
  type: FunctionComponent<P>,
  props: Attributes & Omit<P, 'children'>,
  ...children: ReactNode[]
) =>
  createElement(
    type as unknown as FunctionComponent<Omit<P, 'children'>>,
    props,
    ...children
  )

// 第一个 <tag ...> 开标签的原文
export const openTag = (html: string, tag: string) => {
  const start = html.indexOf(`<${tag}`)
  return html.slice(start, html.indexOf('>', start) + 1)
}

// 元素树的形状: 每个元素一行「缩进 + 标签名 + class」, 与属性的先后无关
export const shape = (html: string) => {
  const lines: string[] = []
  let depth = 0
  for (const [, close, tag, attrs] of html.matchAll(/<(\/?)(\w+)([^>]*)>/g)) {
    if (close) {
      depth--
      continue
    }
    // React 把 class 里的单引号转义成 &#x27; (before:content-[''] 这类类名)
    const cls = (/class="([^"]*)"/.exec(attrs)?.[1] ?? '').replaceAll(
      '&#x27;',
      "'"
    )
    lines.push(`${'  '.repeat(depth)}${tag} ${cls}`.trimEnd())
    if (!attrs.endsWith('/')) depth++
  }
  return lines
}

// id 为 id 的元素开标签之后、第一个子标签之前的文字
export const textOf = (html: string, id: string) =>
  new RegExp(`<\\w+ id="${id}"[^>]*>([^<]*)`).exec(html)?.[1]
