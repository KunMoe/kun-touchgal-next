import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { KunForm, KunSubmitButton } from '../KunForm'

// 提交、单飞与异常兜底的规则在 utils/__tests__/kunSubmitGate.test.ts; 这里只看落到 DOM 上的形状
const render = (isPending?: boolean) =>
  renderToStaticMarkup(
    createElement(
      KunForm,
      { className: 'w-72', role: 'search', isPending, onSubmit: () => {} },
      createElement(KunSubmitButton, { color: 'primary' }, '提交')
    )
  )

const tagOf = (html: string, name: string) => {
  const start = html.indexOf(`<${name}`)
  return html.slice(start, html.indexOf('>', start) + 1)
}

describe('KunForm', () => {
  it('渲染原生 form, 恒 noValidate, 透传其余属性', () => {
    const form = tagOf(render(), 'form')

    expect(form).toContain('noValidate=""')
    expect(form).toContain('class="w-72"')
    expect(form).toContain('role="search"')
    expect(form).not.toContain('action')
  })

  it('提交按钮固定 type=submit', () => {
    expect(tagOf(render(), 'button')).toContain('type="submit"')
  })

  it('表单在途时提交按钮进入在途: 仍可聚焦, 不落原生 disabled', () => {
    const idle = tagOf(render(false), 'button')
    const pending = tagOf(render(true), 'button')

    expect(idle).not.toContain('aria-busy')
    expect(pending).toContain('aria-busy="true"')
    expect(pending).toContain('aria-disabled="true"')
    expect(pending).not.toMatch(/\sdisabled=""/)
  })

  it('表单之外的提交按钮不在途', () => {
    const html = renderToStaticMarkup(
      createElement(KunSubmitButton, null, '提交')
    )

    expect(tagOf(html, 'button')).toContain('type="submit"')
    expect(html).not.toContain('aria-busy')
  })
})
