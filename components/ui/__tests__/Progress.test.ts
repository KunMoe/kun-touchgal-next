import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Progress } from '../Progress'

type ProgressProps = Parameters<typeof Progress>[0]
const html = (props: ProgressProps) =>
  renderToStaticMarkup(createElement(Progress, props))

describe('Progress 的服务端标记', () => {
  it('读屏属性来自 useProgressBar, 数值文案是百分比', () => {
    const markup = html({ value: 30, maxValue: 60, 'aria-label': 'kun' })
    expect(markup).toContain('role="progressbar"')
    expect(markup).toContain('aria-valuenow="30"')
    expect(markup).toContain('aria-valuemax="60"')
    expect(markup).toContain('aria-valuetext="50%"')
  })

  it('挂载满 100ms 之前指示条停在 -100% (照 v2 的长出来的动画)', () => {
    expect(html({ value: 80, 'aria-label': 'kun' })).toContain(
      'transform:translateX(-100%)'
    )
  })

  it('showValueLabel 与 label 渲染在 labelWrapper 里, label 关联到进度条', () => {
    const markup = html({ value: 25, label: '上传', showValueLabel: true })
    expect(markup).toMatch(/<span class="[^"]*" id="([^"]+)">上传<\/span>/)
    const labelId = markup.match(/id="([^"]+)">上传/)![1]
    expect(markup).toContain(`aria-labelledby="${labelId}"`)
    expect(markup).toContain('>25%</span>')
  })
})
