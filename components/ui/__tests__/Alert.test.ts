import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Alert } from '../Alert'
import { InfoCircleIcon, WarningIcon } from '../icons'
import { v2Slots } from '../v2/engine'
import { v2Alert } from '../v2/alert.gen'
import type { AlertProps } from '../Alert'

// 服务端渲染出来的 Alert (调用点都不能关闭, 标记即全部): 属性、槽位顺序与图标照 v2
const html = (props: AlertProps) =>
  renderToStaticMarkup(createElement(Alert, props))

const base = { variant: 'faded', title: '提示', description: '说明' } as const

const classOf = (markup: string) => /class="([^"]*)"/.exec(markup)![1]

describe('Alert 的服务端标记', () => {
  it('根元素带 role="alert"、可见与有标题 / 描述的标记, 以及照 v2 透传的 title 属性', () => {
    const markup = html({ ...base, color: 'secondary' })
    expect(markup).toMatch(
      /^<div role="alert" data-visible="true" data-has-title="true" data-has-description="true" title="提示" class="[^"]*">/
    )
  })

  it('标题、描述、children 依次在主体里', () => {
    const markup = html({
      ...base,
      color: 'warning',
      children: createElement('ul', { 'data-list': '' })
    })
    expect(markup).toMatch(
      /<div class="[^"]*">提示<\/div><div class="[^"]*">说明<\/div><ul data-list=""><\/ul><\/div><\/div>$/
    )
  })

  it.each([
    ['secondary', InfoCircleIcon],
    ['warning', WarningIcon]
  ] as const)('%s 用 v2 那一种图标, 带图标槽位的类名', (color, Icon) => {
    const slots = v2Slots(v2Alert, {
      color,
      variant: 'faded',
      hasContent: true
    })
    const icon = renderToStaticMarkup(
      createElement(Icon, { className: slots.alertIcon })
    )
    expect(html({ ...base, color })).toContain(icon)
  })

  it('根元素的类名取自 v2 的表 (按颜色)', () => {
    for (const color of ['secondary', 'warning'] as const) {
      const slots = v2Slots(v2Alert, {
        color,
        variant: 'faded',
        hasContent: true
      })
      expect(classOf(html({ ...base, color }))).toBe(slots.base)
    }
  })

  // v2 的 hasContent 按 isEmpty 判: 空串算空, false 不算 (LossyNotice 的 `条件 && <ul>` 为假时
  // 仍算有内容)
  it('描述为空串时不渲染描述、不带 data-has-description, 有没有内容按 v2 的 isEmpty 判', () => {
    const empty = html({ ...base, description: '', color: 'warning' })
    expect(empty).not.toContain('data-has-description')
    expect(empty).not.toContain('说明')
    const noContent = v2Slots(v2Alert, {
      color: 'warning',
      variant: 'faded',
      hasContent: false
    })
    expect(classOf(empty)).toBe(noContent.base)

    const withFalse = html({
      ...base,
      description: '',
      color: 'warning',
      children: false
    })
    const hasContent = v2Slots(v2Alert, {
      color: 'warning',
      variant: 'faded',
      hasContent: true
    })
    expect(classOf(withFalse)).toBe(hasContent.base)
  })
})

// 只编译、不执行: 没实现的 v2 属性写了过不了 tsc
export const alertRejectsUnsupported: AlertProps[] = [
  // @ts-expect-error v2 的默认颜色没有调用点
  { ...base, color: 'default' },
  // @ts-expect-error 不能关闭
  { ...base, color: 'warning', isClosable: true },
  // @ts-expect-error 标题必填
  { variant: 'faded', description: '说明', color: 'warning' }
]
