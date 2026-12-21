import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from 'tailwindcss'
import { describe, expect, it } from 'vitest'

// 站点字体只经继承下发 (P19-02): styles/tailwind.css 的 @theme 声明 --font-sans, preflight 的
// html, :host 经 --default-font-family 取它; 等宽字体由 preflight 的 code / kbd / samp / pre 与
// font-mono 取 --font-mono。原来 styles/index.css 里一条不分层的 * { font-family: … !important }
// 把这些等宽意图连同 CodeMirror 的主题一起压掉了。这里编译站点入口, 钉住链路的每一环与不再回去的写法。
// 哪一条变红, 先判断字体还是不是只经继承下发, 再改断言
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const read = (path: string) => readFileSync(join(repoRoot, path), 'utf-8')
const stripComments = (css: string) =>
  css.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '')

const compileSiteEntry = async () => {
  const entry = join(repoRoot, 'styles/index.css')
  const { build } = await compile(readFileSync(entry, 'utf-8'), {
    base: dirname(entry),
    from: entry,
    loadStylesheet: async (id, base) => {
      const path =
        id === 'tailwindcss'
          ? join(repoRoot, 'node_modules/tailwindcss/index.css')
          : resolve(base, id)
      return { path, base: dirname(path), content: readFileSync(path, 'utf-8') }
    }
  })
  // 不传候选类名: 字体链路全在 theme / base 层与 @apply 里。这个文件在 Tailwind 的源码扫描范围内,
  // 写成字面量的类名会让站点的 CSS 多出站点没用到的规则
  return stripComments(build([]))
}

// 最内层的规则块: 选择器是上一个花括号之后到这个 { 之间的文字
const innermostRules = (css: string) =>
  [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selectors: selector
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean),
    body
  }))

const declarationsOf = (body: string, property: string) =>
  body
    .split(';')
    .map((declaration) => declaration.trim())
    .filter((declaration) => declaration.startsWith(`${property}:`))
    .map((declaration) => declaration.slice(property.length + 1).trim())

const rulesSetting = (css: string, property: string) =>
  innermostRules(css).flatMap(({ selectors, body }) =>
    declarationsOf(body, property).map((value) => ({ selectors, value }))
  )

describe('站点字体经继承下发, 不压掉等宽字体', () => {
  it('项目的 @theme 声明了 --font-sans, 编译后与 --font-mono 一起落在 :root 上', async () => {
    // 冻结的 v2 主题层把部分默认主题键登记成 reference (见 tailwind.css 里 --default-transition-duration
    // 的注释), 所以这里看编译产物, 不只看源码
    expect(stripComments(read('styles/tailwind.css'))).toMatch(
      /^@theme\s*\{[^]*?--font-sans:/m
    )
    const css = await compileSiteEntry()
    const root = innermostRules(css).filter(({ selectors }) =>
      selectors.includes(':root')
    )
    const variable = (name: string) =>
      root.flatMap(({ body }) => declarationsOf(body, name))

    const [sans] = variable('--font-sans')
    expect(sans, ':root 上没有 --font-sans').toBeDefined()
    expect(sans).toMatch(/^-apple-system,/)
    expect(sans).toContain("'PingFang SC'")
    expect(variable('--font-mono')).toHaveLength(1)
    expect(variable('--default-font-family')).toEqual(['var(--font-sans)'])
    expect(variable('--default-mono-font-family')).toEqual(['var(--font-mono)'])
  })

  it('preflight 让 html 取站点字体栈、code / kbd / samp / pre 取等宽字体栈', async () => {
    const css = await compileSiteEntry()
    const rules = rulesSetting(css, 'font-family')
    const valueFor = (selector: string) =>
      rules.find(({ selectors }) => selectors.includes(selector))?.value

    expect(valueFor('html')).toMatch(/^var\(--default-font-family,/)
    for (const selector of ['code', 'kbd', 'samp', 'pre']) {
      expect(valueFor(selector), selector).toMatch(
        /^var\(--default-mono-font-family,/
      )
    }
    // 表单控件不继承字体, 由 preflight 接上
    const formControls = innermostRules(css).find(
      ({ selectors, body }) =>
        selectors.includes('input') && declarationsOf(body, 'font').length > 0
    )
    expect(formControls && declarationsOf(formControls.body, 'font')).toEqual([
      'inherit'
    ])
  })

  it('站点样式表里没有带 !important 的 font-family, 也没有给 * 设 font-family 的规则', async () => {
    const rules = rulesSetting(await compileSiteEntry(), 'font-family')
    // 扫描确实走过了产物 (不是因为什么都没扫到才通过)
    expect(rules.length).toBeGreaterThan(0)

    expect(
      rules.filter(({ value }) => /!\s*important/i.test(value)),
      'font-family 不加 !important: 它压过一切普通声明 (含 font-mono 与 CodeMirror 的主题)。' +
        '要改某个第三方组件的字体, 针对那个组件写普通规则'
    ).toEqual([])
    // 主语是裸 * 的规则 (*、body *、.x * …) 直接命中每个元素、不靠继承, 不分层时还压过 preflight 与
    // font-mono, 所以哪怕不带 !important 也会把范围内的等宽字体换掉
    expect(
      rules.filter(({ selectors }) =>
        selectors.some((selector) => /(^|[\s>+~])\*$/.test(selector))
      ),
      '站点字体改 styles/tailwind.css 里的 --font-sans, 不写 * { font-family }'
    ).toEqual([])
  })

  it('CodeMirror 主题引用的字体变量都在 :root 上有定义', async () => {
    const theme = read('components/kun/milkdown/codemirror/theme.ts')
    const referenced = [
      ...theme.matchAll(/fontFamily:\s*'var\((--[\w-]+)\)'/g)
    ].map(([, name]) => name)
    expect(referenced.length).toBeGreaterThan(0)

    const css = await compileSiteEntry()
    const declared = new Set(
      innermostRules(css)
        .filter(({ selectors }) => selectors.includes(':root'))
        .flatMap(({ body }) =>
          body
            .split(';')
            .map((declaration) => declaration.trim().split(':')[0])
            .filter((name) => name.startsWith('--'))
        )
    )
    expect(referenced.filter((name) => !declared.has(name))).toEqual([])
  })
})
