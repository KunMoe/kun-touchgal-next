import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { cn } from '~/utils/cn'
import { Slider } from '../Slider'
import { v2Slots } from '../v2/engine'
import { v2Slider } from '../v2/slider.gen'
import type { SliderProps } from '../Slider'
import { openTag, shape } from './markup'

// 没有 DOM 测试层: 用服务端渲染的标记守住 v2 的 DOM 形状、显示值与填充条。
// 交互 (方向键 / Home / End / 点轨道 / 拖动 / 焦点环) 在真浏览器里另外核对过
const base: SliderProps = {
  label: '单位：像素',
  value: 16,
  onChange: () => undefined,
  minValue: 16,
  maxValue: 48,
  step: 1,
  size: 'sm'
}
const render = (props: Partial<SliderProps>) =>
  renderToStaticMarkup(createElement(Slider, { ...base, ...props }))

// 带某个属性的第一个开标签
const tagWith = (html: string, attr: string) =>
  new RegExp(`<\\w+[^>]*${attr}[^>]*>`).exec(html)?.[0] ?? ''

const fillOf = (html: string) => ({
  track: tagWith(html, 'data-slot="track"'),
  filler: tagWith(html, 'data-slot="filler"')
})

describe('Slider', () => {
  it('DOM 与 v2 一一对应 (含 data-slot), 调用点的 className 并进 base', () => {
    const slots = v2Slots(v2Slider, {
      size: 'sm',
      isDisabled: false,
      disableAnimation: false,
      isVertical: false
    })
    const html = render({ className: 'max-w-md' })

    expect(shape(html)).toEqual([
      `div ${cn(slots.base, 'max-w-md')}`,
      `  div ${slots.labelWrapper}`,
      `    label ${slots.label}`,
      `    output ${slots.value}`,
      `  div ${slots.trackWrapper}`,
      `    div ${slots.track}`,
      `      div ${slots.filler}`,
      `      div ${slots.thumb}`,
      '        div',
      '          input'
    ])
    expect([...html.matchAll(/data-slot="([^"]+)"/g)].map((m) => m[1])).toEqual(
      [
        'base',
        'labelWrapper',
        'label',
        'value',
        'track-wrapper',
        'track',
        'filler',
        'thumb'
      ]
    )
    expect(openTag(html, 'div')).toContain('role="group"')
    expect(openTag(html, 'input')).toContain('type="range"')
  })

  it('显示值: 给了 getValue 用它, 否则按区域格式化', () => {
    expect(
      render({
        label: '设置天数',
        value: 7,
        minValue: 1,
        maxValue: 60,
        getValue: (value) => `${value} 天`
      })
    ).toMatch(/>7 天<\/output>/)
    expect(
      render({ value: 1.5, minValue: 0.5, maxValue: 3, step: 0.1 })
    ).toMatch(/>1\.5<\/output>/)
  })

  it('填充条与轨道两端: 最小值不填, 最大值填满; 越界的受控值先夹进范围', () => {
    const min = fillOf(render({ value: 16 }))
    const max = fillOf(render({ value: 99 }))

    expect(min.filler).toContain('style="left:0%;width:0%"')
    expect(min.track).toContain('data-fill-start="false"')
    expect(min.track).toContain('data-fill-end="false"')
    expect(max.filler).toContain('style="left:0%;width:100%"')
    expect(max.track).toContain('data-fill-start="true"')
    expect(max.track).toContain('data-fill-end="true"')
    expect(openTag(render({ value: 99 }), 'input')).toContain('value="48"')
  })

  it('禁用: 原生 disabled 与禁用类', () => {
    const disabled = v2Slots(v2Slider, {
      size: 'sm',
      isDisabled: true,
      disableAnimation: false,
      isVertical: false
    })
    const html = render({ isDisabled: true })

    expect(openTag(html, 'input')).toMatch(/\sdisabled=""/)
    expect(openTag(html, 'div')).toContain(`class="${disabled.base}"`)
  })
})
