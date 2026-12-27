import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { kunBreadcrumbJsonLd } from '~/utils/structuredData'
import { KunJsonLd } from '../JsonLd'

const render = (data: Record<string, unknown> | null) =>
  renderToStaticMarkup(createElement(KunJsonLd, { data }))

const TAG = /^<script type="application\/ld\+json">([\s\S]*)<\/script>$/

describe('KunJsonLd', () => {
  // 浏览器遇到第一个 </script> 就结束这个标签, <!-- 会让后面的 </script> 不再算数
  it.each([
    '</script><img src=x onerror=alert(1)>',
    '</SCRIPT >',
    '<!--<script>',
    `引号 " ' & 反斜杠 \\`
  ])('名字 %s 不会断出标签, 解析回来还是原文', (name) => {
    const data = kunBreadcrumbJsonLd('/a555829b', name)!
    const body = TAG.exec(render(data))?.[1]

    expect(body).toBeDefined()
    expect(body).not.toContain('<')
    const parsed = JSON.parse(body!)
    expect(parsed).toEqual(data)
    expect(parsed.itemListElement[1].name).toBe(name)
  })

  it('没有数据时什么都不渲染', () => {
    expect(render(null)).toBe('')
  })
})
