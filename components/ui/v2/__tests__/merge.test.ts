import { twMerge } from 'tailwind-merge'
import { describe, expect, it } from 'vitest'
import { v2TwMerge } from '../merge'

// v2 的刻度名拼出来写 (v2`text-|small` 即 text-small): 测试文件在 Tailwind 的源码扫描范围里, 字面量会让
// 站点的 CSS 多出这些名字的规则 (见 engine.ts 文件头)
const v2 = (strings: TemplateStringsArray) =>
  strings.raw.join('').replaceAll('|', '')

// merge.ts 抄来的 v2 合并配置在行为上的含义; 与主题包的配置逐项相同的核对在 tables.test.ts (过渡期)
describe('v2TwMerge', () => {
  it('认识 v2 的刻度名: 同组的后者胜出, 与颜色类不互删', () => {
    expect(v2TwMerge(v2`text-|small text-danger`)).toBe(
      v2`text-|small text-danger`
    )
    expect(v2TwMerge(v2`text-|tiny text-|large`)).toBe(v2`text-|large`)
    expect(v2TwMerge(v2`border-|small border-danger`)).toBe(
      v2`border-|small border-danger`
    )
    expect(v2TwMerge(v2`border-|small border-|medium`)).toBe(v2`border-|medium`)
    expect(v2TwMerge(v2`rounded-|small rounded-|large`)).toBe(
      v2`rounded-|large`
    )
    expect(v2TwMerge(v2`shadow-|small shadow-|large`)).toBe(v2`shadow-|large`)
    expect(v2TwMerge(v2`opacity-|disabled opacity-50`)).toBe('opacity-50')
    expect(v2TwMerge(v2`h-|divider h-4`)).toBe('h-4')
    expect(
      v2TwMerge('bg-stripe-gradient-default bg-stripe-gradient-danger')
    ).toBe('bg-stripe-gradient-danger')
    expect(v2TwMerge('transition-background transition-colors')).toBe(
      'transition-colors'
    )
  })

  it('这份配置为什么必须有: 默认配置把 text-{small} / border-{small} 当成颜色类删掉', () => {
    expect(twMerge(v2`text-|small text-danger`)).toBe('text-danger')
    expect(twMerge(v2`border-|small border-danger`)).toBe('border-danger')
  })
})
