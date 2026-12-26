import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// 小字的对比度: styles/tailwind.css 用不分层的规则盖住 v2 色板里几档不够深 (暗色下不够亮) 的颜色,
// 这里按「冻结层的值 + 覆盖」算出两套主题实际生效的颜色, 核对它们落在各自的底色上不低于
// WCAG 1.4.3 对小字的要求。只算颜色, 不渲染: 调用点换了底色这里看不出来, 那要在浏览器里跑 axe
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const read = (path: string) =>
  readFileSync(join(repoRoot, path), 'utf-8')
    .replace(/\r\n/g, '\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')

const MIN_RATIO = 4.5
const THEMES = ['light', 'dark'] as const
type Theme = (typeof THEMES)[number]
type Rgb = [number, number, number]

const themeCss = read('styles/heroui-v2-theme.css')
const entryCss = read('styles/tailwind.css')

const colorsIn = (body: string) =>
  Object.fromEntries(
    [
      ...body.matchAll(/--heroui-([a-z0-9-]+):\s*([\d.]+ [\d.]+% [\d.]+%);/g)
    ].map(([, name, value]) => [name, value])
  )

const frozenBlock = (head: string) => {
  const at = themeCss.indexOf(head)
  expect(at, `冻结主题层里没有 ${head}`).toBeGreaterThan(-1)
  return colorsIn(themeCss.slice(at + head.length).split('}')[0])
}

// 入口里顶格写的规则 = 不在任何 @layer 里。选择器只认这几种, 新写法要在这里说明它对哪套主题生效
const APPLIES_TO: Record<string, readonly Theme[]> = {
  ':root': THEMES,
  ':root:not(.dark)': ['light'],
  '.dark': ['dark']
}
const overrides = [...entryCss.matchAll(/^([^\s@}][^{}]*?)\s*\{([^{}]*)\}/gm)]
  .map(([, selector, body]) => ({ selector, colors: colorsIn(body) }))
  .filter(({ colors }) => Object.keys(colors).length > 0)

const effectiveColors = (theme: Theme) =>
  Object.assign(
    {},
    frozenBlock(':root, [data-theme=light] {'),
    theme === 'dark' ? frozenBlock('@utility dark {') : {},
    ...overrides
      .filter(({ selector }) => APPLIES_TO[selector]?.includes(theme))
      .map(({ colors }) => colors)
  ) as Record<string, string>

const toRgb = (hsl: string): Rgb => {
  const [h, s, l] = hsl.split(' ').map((part) => Number.parseFloat(part))
  const chroma = (s / 100) * Math.min(l / 100, 1 - l / 100)
  const channel = (n: number) => {
    const k = (n + h / 30) % 12
    const value = l / 100 - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    // 浏览器把颜色落到 8 位, 比值按落定之后的算
    return Math.round(value * 255)
  }
  return [channel(0), channel(8), channel(4)]
}

const blend = (top: Rgb, alpha: number, bottom: Rgb) =>
  top.map((value, i) => value * alpha + bottom[i] * (1 - alpha)) as Rgb

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const contrast = (a: Rgb, b: Rgb) => {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (lighter + 0.05) / (darker + 0.05)
}

interface Pair {
  usage: string
  text: string
  surface: string
  // 半透明的底 (标签的 20% 色块) 叠在 surface 上
  tint?: { color: string; alpha: number }
}

const PAIRS: Record<Theme, Pair[]> = {
  light: [
    {
      usage: '用户名下的说明, 页面底',
      text: 'foreground-400',
      surface: 'background'
    },
    {
      usage: '用户名下的说明, 卡片底',
      text: 'foreground-400',
      surface: 'content1'
    },
    {
      usage: '输入框、选择框与表头的文字',
      text: 'foreground-500',
      surface: 'default-100'
    },
    { usage: '次要文字', text: 'default-500', surface: 'background' },
    { usage: '标签页标题', text: 'default-500', surface: 'default-100' },
    {
      usage: '红色标签',
      text: 'danger-600',
      surface: 'content1',
      tint: { color: 'danger', alpha: 0.2 }
    }
  ],
  dark: [
    {
      usage: '用户名下的说明, 页面底',
      text: 'foreground-400',
      surface: 'background'
    },
    {
      usage: '用户名下的说明, 卡片底',
      text: 'foreground-400',
      surface: 'content1'
    },
    {
      usage: '输入框、选择框与表头的文字',
      text: 'foreground-500',
      surface: 'default-100'
    },
    { usage: '次要文字', text: 'default-500', surface: 'content1' },
    { usage: '标签页标题', text: 'default-500', surface: 'default-100' },
    {
      usage: '红色标签',
      text: 'danger-500',
      surface: 'content1',
      tint: { color: 'danger', alpha: 0.2 }
    }
  ]
}

describe('小字的对比度', () => {
  it('覆盖色板的规则都不分层, 选择器说得清对哪套主题生效', () => {
    expect(overrides.map(({ selector }) => selector)).not.toEqual([])
    expect(
      overrides
        .map(({ selector }) => selector)
        .filter((selector) => !Object.hasOwn(APPLIES_TO, selector))
    ).toEqual([])
    // 顶格的规则之外不许再有覆盖: 写进 @layer 或 @media 里的上面读不到
    const declared = entryCss.match(/--heroui-[a-z0-9-]+\s*:/g) ?? []
    const parsed = overrides.flatMap(({ colors }) => Object.keys(colors))
    expect(declared).toHaveLength(parsed.length)
  })

  it.each(
    THEMES.flatMap((theme) => PAIRS[theme].map((pair) => ({ theme, ...pair })))
  )(
    '$theme: $usage ($text / $surface) 不低于 4.5',
    ({ theme, text, surface, tint }) => {
      const colors = effectiveColors(theme)
      const base = toRgb(colors[surface])
      const background = tint
        ? blend(toRgb(colors[tint.color]), tint.alpha, base)
        : base
      expect(contrast(toRgb(colors[text]), background)).toBeGreaterThanOrEqual(
        MIN_RATIO
      )
    }
  )
})
