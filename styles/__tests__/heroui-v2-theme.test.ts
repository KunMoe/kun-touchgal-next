import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from 'tailwindcss'
import { describe, expect, it } from 'vitest'

// styles/heroui-v2-theme.css 是从 HeroUI v2 的 Tailwind 插件生成后冻结的主题层 (来历见文件头),
// 替代原来的 @plugin。这里钉住三件事: 入口怎么接它、它的内容没被手改、接上之后编译出来的
// 关键行为 (项目自己的 dark 变体胜出、过渡默认时长、主题键内联不输出变量)
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const read = (path: string) => readFileSync(join(repoRoot, path), 'utf-8')
const stripComments = (css: string) =>
  css.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '')

describe('HeroUI v2 冻结主题层', () => {
  it('styles/tailwind.css 不再加载插件, 只导入一次冻结层, 且排在 @custom-variant dark 之前', () => {
    // 按行首匹配指令: 注释里会提到这些词, @source 的 glob 里又有 "/*", 不能先剥注释
    const css = read('styles/tailwind.css').replace(/\r\n/g, '\n')
    expect(css).not.toMatch(/^\s*@plugin\b/m)

    const imports = css.match(/^@import '\.\/heroui-v2-theme\.css';$/gm) ?? []
    expect(imports).toHaveLength(1)

    // 冻结层也定义了 dark 变体 (插件的 addVariant), 同名变体后声明的生效, 项目的要排在它后面
    const at = css.search(/^@import '\.\/heroui-v2-theme\.css';$/m)
    expect(css.search(/^@import 'tailwindcss';$/m)).toBeGreaterThan(-1)
    expect(css.search(/^@import 'tailwindcss';$/m)).toBeLessThan(at)
    expect(at).toBeLessThan(css.search(/^@custom-variant dark\b/m))
  })

  it('冻结层的内容 (去掉注释) 与生成时一致', () => {
    // 值不手改: 要改就重新生成或在别处覆盖, 同时更新这里的摘要并在提交里说明理由。
    // 注释不计入摘要, 改文件头的说明不必动它
    const digest = createHash('sha256')
      .update(stripComments(read('styles/heroui-v2-theme.css')))
      .digest('hex')
    expect(digest).toBe(
      '64f964be394d582ad5d3abce5ca9ac291599ebd766fe93a7a8356e9ad6f68d7a'
    )
  })

  it('经入口编译: dark 变体用项目的定义, 过渡默认 150ms, 主题键内联且不输出变量', async () => {
    const entry = join(repoRoot, 'styles/tailwind.css')
    const { build } = await compile(readFileSync(entry, 'utf-8'), {
      base: dirname(entry),
      from: entry,
      loadStylesheet: async (id, base) => {
        const path =
          id === 'tailwindcss'
            ? join(repoRoot, 'node_modules/tailwindcss/index.css')
            : resolve(base, id)
        return {
          path,
          base: dirname(path),
          content: readFileSync(path, 'utf-8')
        }
      }
    })
    // 带变体的类名拼出来写: 这个文件也在 Tailwind 的源码扫描范围里, 写成字面量会让站点的 CSS
    // 多出站点没用到的规则 (实测多 3 条)
    const [dark, light] = ['dark', 'light'].map((variant) => ({
      candidate: [variant, 'bg-primary'].join(':'),
      selector: ['.', variant, '\\:bg-primary'].join('')
    }))
    const css = build([dark.candidate, light.candidate, 'transition-colors'])

    expect(css).toContain(`${dark.selector}:is(.dark *) {`)
    expect(css).not.toContain(`${dark.selector}.dark`)
    expect(css).toContain(`${light.selector}.light {`)
    expect(css).toContain(`${light.selector}[data-theme='light'] {`)

    // 冻结层把 --default-transition-duration 登记成 reference (照插件), tailwind.css 要显式补回
    expect(css).toContain('--default-transition-duration: 150ms;')

    expect(css).toContain('background-color: hsl(var(--heroui-primary) / 1);')
    expect(css).not.toContain('--color-primary:')
  })
})
