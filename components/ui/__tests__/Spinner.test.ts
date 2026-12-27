import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Spinner } from '../Spinner'
import { openTag } from './markup'

describe('Spinner', () => {
  it('对读屏隐藏, 不在没有 role 的 div 上写名字', () => {
    const root = openTag(
      renderToStaticMarkup(createElement(Spinner, {})),
      'div'
    )
    expect(root).toContain('aria-hidden="true"')
    expect(root).not.toContain('aria-label')
  })
})
