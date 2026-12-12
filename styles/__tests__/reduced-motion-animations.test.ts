import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from 'tailwindcss'
import { describe, expect, it } from 'vitest'

// 减弱动态 (T82): 装饰性的 animate 工具类在 prefers-reduced-motion 下只由 styles/tailwind.css 里一个
// 顶层的 @media 块关掉: 工具类取的是 :root 上的动画变量, 块里把它置为 none。这里拿源码里实际写到的
// animate 工具类与项目 @theme 声明的动画, 同那个块和下面的白名单逐项对账, 新加的动画不表态就红。
// 类名与变量名一律运行时拼: 这个文件也在 Tailwind 的源码扫描范围里, 写成字面量会让站点的 CSS
// 多出站点没用到的规则
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const read = (path: string) => readFileSync(join(repoRoot, path), 'utf-8')
const stripComments = (css: string) =>
  css.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '')

const utility = (name: string) => ['animate', name].join('-')
const variable = (name: string) => ['--animate', name].join('-')

// 减弱动态时照常运行的动画, 每条写理由。名字要么在源码里用到、要么在项目 @theme 里声明
const KEEP_UNDER_REDUCED_MOTION: Record<string, string> = {
  none: '不是动画: 它就是关掉动画的那个工具类',
  spin: '加载指示: 表示「正在进行」, 属 WCAG 2.3.3 的必要动效',
  'spinner-ease-spin':
    'v2 Spinner 的加载指示, 理由同 spin (冻结层内联取值, 也关不掉)',
  'spinner-linear-spin':
    'v2 Spinner 的加载指示, 理由同 spin (冻结层内联取值, 也关不掉)'
}
const isKept = (name: string) => Object.hasOwn(KEEP_UNDER_REDUCED_MOTION, name)

// 写类名的源码目录。测试不计: 测试里的类名按上面的约定运行时拼
const SOURCE_DIRS = [
  'app',
  'components',
  'hooks',
  'utils',
  'lib',
  'store',
  'constants',
  'config'
]

// 前面不接字母数字与连字符 (排除变量名), 变体前缀以冒号结尾、照样认得出;
// 名字的位置是方括号或圆括号的, 是任意值
const ANIMATE_TOKEN = /(?<![\w-])animate-(?:([a-z0-9]+(?:-[a-z0-9]+)*)|[[(])/g

const scanSources = () => {
  const used = new Set<string>()
  const arbitrary: string[] = []
  for (const dir of SOURCE_DIRS) {
    const entries = readdirSync(join(repoRoot, dir), {
      recursive: true,
      encoding: 'utf-8'
    })
    for (const entry of entries) {
      if (
        !/\.(tsx?|jsx?|mjs|cjs|css|mdx?)$/.test(entry) ||
        entry.includes('__tests__')
      ) {
        continue
      }
      const file = join(dir, entry)
      for (const [, name] of read(file).matchAll(ANIMATE_TOKEN)) {
        if (name === undefined) {
          arbitrary.push(file)
        } else {
          used.add(name)
        }
      }
    }
  }
  return { used, arbitrary }
}

// open 指向一个 {, 返回与它配对的 } 之间的内容
const blockBody = (css: string, open: number) => {
  let depth = 0
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') {
      depth++
    } else if (css[i] === '}' && --depth === 0) {
      return css.slice(open + 1, i)
    }
  }
  throw new Error('花括号不配平')
}

const isTopLevel = (css: string, at: number) => {
  const before = css.slice(0, at)
  return before.split('{').length === before.split('}').length
}

const tailwindCss = stripComments(read('styles/tailwind.css'))
const REDUCE_HEAD = '@media (prefers-reduced-motion: reduce) {'

const declaredInProjectTheme = () => {
  // 项目自己的 @theme 不带选项; 冻结层的那个在 heroui-v2-theme.css 里
  const heads = [...tailwindCss.matchAll(/^@theme\s*\{/gm)]
  expect(heads).toHaveLength(1)
  const [head] = heads
  const body = blockBody(tailwindCss, head.index + head[0].length - 1)
  const prefix = variable('')
  // 声明前面是 ; { } 之一 (关键帧块之后也一样), 按这三个字符切开逐段看
  return new Set(
    body
      .split(/[;{}]/)
      .map((declaration) => declaration.trim())
      .filter((declaration) => declaration.startsWith(prefix))
      .map((declaration) => declaration.slice(prefix.length).split(':')[0])
  )
}

const findReduceBlock = () => {
  const at = tailwindCss.indexOf(REDUCE_HEAD)
  expect(at, 'styles/tailwind.css 缺少减弱动态块').toBeGreaterThan(-1)
  expect(tailwindCss.indexOf(REDUCE_HEAD, at + 1)).toBe(-1)
  return { at, body: blockBody(tailwindCss, at + REDUCE_HEAD.length - 1) }
}

const parseReduceBlock = () => {
  const { body } = findReduceBlock()
  const root = /^\s*:root\s*\{([^{}]*)\}\s*$/.exec(body)
  expect(root, '块里只有一条 :root 规则').not.toBeNull()
  const declarations = (root?.[1] ?? '')
    .split(';')
    .map((declaration) => declaration.trim())
    .filter(Boolean)
  const prefix = variable('')
  const names = declarations.map((declaration) => {
    const [property, value] = declaration.split(':').map((part) => part.trim())
    expect(property.startsWith(prefix), declaration).toBe(true)
    expect(value, declaration).toBe('none')
    return property.slice(prefix.length)
  })
  expect(new Set(names).size).toBe(names.length)
  return new Set(names)
}

const compileSiteEntry = async (candidates: string[]) => {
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
  return build(candidates)
}

describe('减弱动态下的 animate 工具类', () => {
  it('源码里的 animate 工具类都取主题里的具名动画, 不写任意值', () => {
    const { used, arbitrary } = scanSources()
    // 扫描确实走过了源码 (不是因为什么都没扫到才通过)
    expect(used.has('pulse')).toBe(true)
    expect(
      arbitrary,
      'animate 不要写方括号或圆括号的任意值: 在 styles/tailwind.css 的 @theme 里声明具名动画, ' +
        '再在减弱动态块里置为 none 或进这个文件的白名单'
    ).toEqual([])
  })

  it('减弱动态块在 styles/tailwind.css 的顶层, 只把 :root 上的动画变量置为 none', () => {
    const { at } = findReduceBlock()
    // 块之前的花括号全部配平 = 它不在 @layer / @theme / 别的 at 规则里。主题变量在 @layer theme 里,
    // 不分层的规则才不论先后都压得过它
    expect(isTopLevel(tailwindCss, at)).toBe(true)
    expect(parseReduceBlock().size).toBeGreaterThan(0)
  })

  it('用到的与项目 @theme 声明的动画, 不是在减弱动态块里置为 none, 就是在白名单里', () => {
    const { used } = scanSources()
    const declared = declaredInProjectTheme()
    const reduced = parseReduceBlock()
    const unaccounted = [...new Set([...used, ...declared])].filter(
      (name) => !reduced.has(name) && !isKept(name)
    )
    expect(
      unaccounted,
      '新的动画要表态: 在 styles/tailwind.css 的减弱动态块里置为 none, 或者进这个文件的白名单并写理由'
    ).toEqual([])
  })

  it('白名单与减弱动态块不重叠, 也不含既没用到、也没声明的名字', () => {
    const { used } = scanSources()
    const declared = declaredInProjectTheme()
    const reduced = parseReduceBlock()
    const kept = Object.keys(KEEP_UNDER_REDUCED_MOTION)

    expect(kept.filter((name) => reduced.has(name))).toEqual([])
    expect(
      [...reduced, ...kept].filter(
        (name) => !used.has(name) && !declared.has(name)
      )
    ).toEqual([])
  })

  it('经站点入口编译: 块里的每个工具类都由变量取值, 块本身仍在顶层', async () => {
    const reduced = [...parseReduceBlock()]
    const css = await compileSiteEntry(reduced.map(utility))
    const themeHead = '@layer theme {'
    const theme = blockBody(css, css.indexOf(themeHead) + themeHead.length - 1)

    for (const name of reduced) {
      const selector = `.${utility(name)} {`
      expect(css.indexOf(selector), selector).toBeGreaterThan(-1)
      // 冻结层那样以 inline 登记的变量, 工具类直接写死值, 置 none 不起作用
      expect(css.slice(css.indexOf(selector)).split('}')[0]).toContain(
        `animation: var(${variable(name)});`
      )
      // 变量照常输出在主题层, 没开减弱动态的访客动画不变
      const value = new RegExp(`${variable(name)}: ([^;]+);`).exec(theme)
      expect(value?.[1], variable(name)).toBeDefined()
      expect(value?.[1]).not.toBe('none')
    }

    const at = css.indexOf(`${REDUCE_HEAD}\n  :root {`)
    expect(at).toBeGreaterThan(-1)
    expect(isTopLevel(css, at)).toBe(true)
  })
})
