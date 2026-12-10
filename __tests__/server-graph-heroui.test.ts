import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// HeroUI 与 RSC 交界处有两条约束, 构建不报错, 只在运行时 (动态路由上甚至只在被访问时) 露出来:
//
// 1. Server Component 里不能写 as={Link}。函数 prop 无法跨 RSC 边界序列化: Next 16 的服务端图里
//    next/link 是裸函数而不是 client reference, 预渲染或 flight 序列化时直接抛错。要链接式按钮用
//    components/ui/LinkButton.tsx 的 KunLinkButton。
// 2. Server Component 里不能用 Tooltip / Popover / Dropdown 这类靠 cloneElement 往 trigger 上注入
//    属性的浮层。它们是客户端组件, 而从服务端传过去的 children 在 SSR 那一刻还是 lazy reference:
//    isValidElement 为 false, Tooltip 降级成 <p> 包装, 客户端解析完再走 cloneElement, 两边标签
//    不同, 水合失败 (首页的 Discord 按钮, 修在 components/home/hero/DiscordButton.tsx)。
//    需要这类浮层时, 连同 trigger 整段放进一个 'use client' 模块。
//
// 「文件头没有 'use client'」不等于在服务端渲染: 被客户端组件导入的模块落在客户端边界以内,
// 上面两种写法在那里都合法 (as={Link} 现在只出现在 'use client' 模块里: 首页导航的 HeroUI Button、
// 个人主页的链接标签; components/ui/ 的 KunLinkButton / KunCardLink 直接渲染 next/link, 不写 as,
// 也不带 'use client')。所以这里从 app/**/*.tsx 出发沿 import 边走, 遇到 'use client' 就停,
// 只对真正留在服务端的那张图执法。
const repoRoot = fileURLToPath(new URL('../', import.meta.url))

const listSourceFiles = (dir: string) =>
  readdirSync(join(repoRoot, dir), { recursive: true, encoding: 'utf-8' })
    .filter((entry) => /\.tsx$/.test(entry) && !entry.includes('__tests__'))
    .map((entry) => join(repoRoot, dir, entry))

const readSource = (file: string) => readFileSync(file, { encoding: 'utf-8' })

// 下面三段解析约束与 __tests__/client-bundle-boundary.test.ts 相同 (各自成立的理由见那里的注释):
// 整句 import type / export type 不产生运行时依赖, 排除; 语句体的负向前瞻锚在行首、不跨越下一条
// import / export 行 (项目无分号, 宽字符类会让一条语句吞掉下一条); 末尾有反静默断言
// 分组: 1 整句 type-only 的标记, 2 绑定子句 (default、{ … }、* as ns), 3 来源
const STATIC_IMPORT =
  /^[ \t]*(?:import|export)(\s+type\b)?((?:(?!^[ \t]*(?:import|export)\b)[\s\S])*?)\sfrom\s*['"]([^'"]+)['"]/gm
const BARE_IMPORT = /^[ \t]*import\s*['"]([^'"]+)['"]/gm
const DYNAMIC_IMPORT = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g

const collectSpecifiers = (source: string) => {
  const specifiers: string[] = []
  for (const match of source.matchAll(STATIC_IMPORT)) {
    if (match[1]) {
      continue
    }
    specifiers.push(match[3])
  }
  for (const match of source.matchAll(BARE_IMPORT)) {
    specifiers.push(match[1])
  }
  // 服务端模块里的 import() (next/dynamic) 只是分包, 被导入的模块没有 'use client' 就仍在服务端渲染
  for (const match of source.matchAll(DYNAMIC_IMPORT)) {
    specifiers.push(match[1])
  }
  return specifiers
}

const resolveSpecifier = (specifier: string, fromFile: string) => {
  let base: string
  if (specifier.startsWith('~/')) {
    base = join(repoRoot, specifier.slice(2))
  } else if (specifier.startsWith('.')) {
    base = resolve(dirname(fromFile), specifier)
  } else {
    return null
  }

  const candidates = [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx')
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}

// 指令之前只允许空白与注释
const isClientModule = (source: string) =>
  /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(['"])use client\1/.test(source)

// as 的值只要不是字符串字面量就算: 标识符、成员访问 (motion.div)、条件表达式都可能是函数。
// 拿变量存一个标签名再传 (as={tag}) 也会报, 改成直接写字面量或把这一段挪进客户端模块。
// 按文本认, 不解析语法: 服务端模块的注释与字符串里出现 as={…} 同样会报
const FUNCTION_VALUED_AS =
  /\sas=\{\s*(?!(?:'[^'{}]*'|"[^"{}]*"|`[^`${}]*`)\s*\})([^}]*)\}/g

const findFunctionValuedAs = (source: string) =>
  [...source.matchAll(FUNCTION_VALUED_AS)].map(
    (match) => `as={${match[1].trim()}}`
  )

// 往 trigger 上 cloneElement 的浮层, 按导入的名字认, 不看来源 (@heroui/react、子包、项目里的再导出都算)。
// Popover / Dropdown 自己也在内: 它们拿 Children.toArray 把 trigger 与 content 拆开
const OVERLAY_NAMES = [
  'Tooltip',
  'Popover',
  'PopoverTrigger',
  'Dropdown',
  'DropdownTrigger',
  // components/kun/floating-card/KunUserCardTooltip.tsx: 把自己的 children 原样交给 Tooltip 当 trigger,
  // 从服务端传 children 给它与直接用 Tooltip 是同一回事。KunUser / KunAvatar 在自己的客户端模块里
  // 造好 trigger 再交给它, 服务端可以用
  'KunUserCardTooltip'
]

// 一条 import / export … from 语句带进来的名字: 默认导入取本地名, 具名的取导入名 (as 之前),
// 带 type 修饰的成员不算
const importedNames = (clause: string) => {
  const names: string[] = []
  const braces = clause.match(/\{([\s\S]*)\}/)
  const head = braces ? clause.slice(0, braces.index) : clause
  const defaultName = head.match(/^\s*([A-Za-z_$][\w$]*)/)
  if (defaultName) {
    names.push(defaultName[1])
  }
  for (const part of braces ? braces[1].split(',') : []) {
    const member = part.trim()
    if (!member || /^type\s/.test(member)) {
      continue
    }
    names.push(member.split(/\s+as\s+/)[0].trim())
  }
  return names
}

const findOverlayUsages = (source: string) => {
  const found: string[] = []
  for (const match of source.matchAll(STATIC_IMPORT)) {
    if (match[1]) {
      continue
    }
    for (const name of importedNames(match[2])) {
      if (OVERLAY_NAMES.includes(name)) {
        found.push(`${name} ← '${match[3]}'`)
      }
    }
  }
  // 命名空间导入 (import * as H) 之后的 <H.Tooltip>
  const member = new RegExp(
    `<[A-Za-z_$][\\w$]*\\.(${OVERLAY_NAMES.join('|')})\\b`,
    'g'
  )
  for (const match of source.matchAll(member)) {
    found.push(`${match[0].slice(1)} (成员写法)`)
  }
  return found
}

// 服务端图里的模块不直接导入 @heroui/*。@heroui/react 的 barrel 自己没有 'use client', 顶层还直接
// 导入了 @react-aria/visually-hidden 与 framer-utils 的实现; 在服务端层导入它时实际求值到什么, 取决于
// optimizePackageImports 的改写, 而它在服务端层 (Turbopack) 的行为没有文档、这里也没有验证过。
// 所以服务端组件要用的几样经 components/ui 下的同名模块拿, 不依赖那条改写: Card、Chip、Divider 是不带
// 'use client' 的自有实现, 不导入 @heroui/*; Avatar、Progress 与 KunImage 是 'use client' 模块, 服务端
// 看到的只是客户端引用。服务端图里只适合用不检查子元素的叶子组件。靠子元素类型上的静态方法或 Children / cloneElement
// 认子项的 (Tabs、Accordion、Breadcrumbs、Table、Listbox、AvatarGroup), 从服务端把子项传进去时子项
// 在 SSR 那一刻还是 lazy 引用, 与上面的第 2 条是同一回事: 连同子项整段放进一个 'use client' 模块。
// 唯一的例外是 utils/cn.ts 读 @heroui/theme 的 twMerge 配置: 纯数据与纯函数, 不带 React 上下文
const HEROUI_ALLOWED_IN_SERVER_GRAPH: Record<string, string[]> = {
  'utils/cn.ts': ['@heroui/theme']
}

const findHeroUIImports = (source: string) =>
  collectSpecifiers(source).filter((specifier) =>
    specifier.startsWith('@heroui/')
  )

// components/ui 下按子元素的类型认子项的那几个模块 (上面注释里说的那一类: Tabs、Table 是自有实现,
// 仍用 react-stately 的集合构造器; Listbox、Autocomplete 是再导出; 加上拿 Children 拆 trigger /
// content / menu 的 Dropdown、Popover): 它们不带 @heroui/ 的来源, 上一条认不出, 所以按模块路径另拦
// 一道。Navbar 不在其中: 它不再按元素类型挑子项 (见 components/ui/Navbar.tsx)。别名与相对路径两种写法都认
const CHILD_TYPED_UI_MODULE =
  /(?:^|\/)ui\/(?:Autocomplete|Dropdown|Listbox|Popover|Table|Tabs)$/

const findChildTypedUiImports = (source: string) =>
  collectSpecifiers(source).filter((specifier) =>
    CHILD_TYPED_UI_MODULE.test(specifier)
  )

const entries = listSourceFiles('app')
const visited = new Set(entries)
const parent = new Map<string, string>()
const serverModules: string[] = []
const queue = [...entries]

while (queue.length) {
  const current = queue.shift()!
  const source = readSource(current)
  if (isClientModule(source)) {
    continue
  }
  serverModules.push(current)
  for (const specifier of collectSpecifiers(source)) {
    const resolved = resolveSpecifier(specifier, current)
    if (!resolved || visited.has(resolved)) {
      continue
    }
    visited.add(resolved)
    parent.set(resolved, current)
    queue.push(resolved)
  }
}

const describeChain = (file: string) => {
  const chain = [file]
  let cursor = parent.get(file)
  while (cursor) {
    chain.unshift(cursor)
    cursor = parent.get(cursor)
  }
  return chain.map((entry) => relative(repoRoot, entry)).join('\n    → ')
}

const violationsOf = (find: (source: string) => string[]) =>
  serverModules.flatMap((file) =>
    find(readSource(file)).map((hit) => `${hit}\n    ${describeChain(file)}`)
  )

// 检测函数是这道防线的承重件: 漏认一种写法, 图上的断言照样全绿
describe('import 提取', () => {
  it('抓得到各种值导入写法, 整句 type-only 不算', () => {
    expect(
      collectSpecifiers(
        [
          `import Kun from '~/a'`,
          `import {`,
          `  b,`,
          `  type C`,
          `} from '~/b'`,
          `import type { D } from '~/c'`,
          `export type { E } from '~/d'`,
          `export { f } from '~/e'`,
          `export * from '~/f'`,
          `import '~/g'`,
          `const H = dynamic(() => import('~/h'))`
        ].join('\n')
      )
    ).toEqual(['~/a', '~/b', '~/e', '~/f', '~/g', '~/h'])
  })

  it('无分号风格下 type-only 语句不吞掉相邻的值导入', () => {
    expect(
      collectSpecifiers(
        [
          `export type Foo = { a: string }`,
          `import { b } from '~/b'`,
          `export const X = { c: 1 }`,
          `import type { D } from '~/d'`
        ].join('\n')
      )
    ).toEqual(['~/b'])
  })
})

describe("'use client' 判定", () => {
  it.each([
    [`'use client'\nimport a from 'a'`, true],
    [`"use client"\n`, true],
    [`// 说明\n/* 块注释 */\n'use client'\n`, true],
    [`import a from 'a'\n'use client'\n`, false],
    [`// 'use client'\nimport a from 'a'`, false],
    [`import 'server-only'\n`, false]
  ])('%j → %s', (source, expected) => {
    expect(isClientModule(source)).toBe(expected)
  })
})

describe('as 检测', () => {
  it.each([
    [`<Button as={Link} href="/">x</Button>`, ['as={Link}']],
    [`<Card\n  isPressable\n  as={Link}\n  href="/"\n/>`, ['as={Link}']],
    [`<Box as={motion.div} />`, ['as={motion.div}']],
    [`<Button as={external ? 'a' : Link} />`, [`as={external ? 'a' : Link}`]],
    [`<Button as={tag} />`, ['as={tag}']]
  ])('报: %s', (source, expected) => {
    expect(findFunctionValuedAs(source)).toEqual(expected)
  })

  it.each([
    `<Button as="a" href="/">x</Button>`,
    `<Button as={'a'} href="/">x</Button>`,
    '<Button as={`span`} />',
    `<Button alias={Link} has={Link} />`,
    `const cast = value as Link`,
    `<KunLinkButton href="/">x</KunLinkButton>`
  ])('不报: %s', (source) => {
    expect(findFunctionValuedAs(source)).toEqual([])
  })
})

describe('浮层检测', () => {
  it.each([
    [
      `import { Tooltip } from '@heroui/tooltip'`,
      [`Tooltip ← '@heroui/tooltip'`]
    ],
    [
      `import {\n  Button,\n  Popover,\n  PopoverTrigger as Trigger\n} from '@heroui/react'`,
      [`Popover ← '@heroui/react'`, `PopoverTrigger ← '@heroui/react'`]
    ],
    [
      `import { Dropdown, DropdownTrigger } from '~/components/ui/Dropdown'`,
      [
        `Dropdown ← '~/components/ui/Dropdown'`,
        `DropdownTrigger ← '~/components/ui/Dropdown'`
      ]
    ],
    [`import Tooltip from './Tooltip'`, [`Tooltip ← './Tooltip'`]],
    [`export { Tooltip } from '@heroui/react'`, [`Tooltip ← '@heroui/react'`]],
    [
      `import { KunUserCardTooltip } from '~/components/kun/floating-card/KunUserCardTooltip'`,
      [
        `KunUserCardTooltip ← '~/components/kun/floating-card/KunUserCardTooltip'`
      ]
    ],
    [
      `import * as H from '@heroui/react'\nexport const A = () => <H.Tooltip content="x"><b /></H.Tooltip>`,
      ['H.Tooltip (成员写法)']
    ]
  ])('报: %s', (source, expected) => {
    expect(findOverlayUsages(source)).toEqual(expected)
  })

  it.each([
    `import { Card, CardBody } from '@heroui/card'`,
    `import type { Tooltip } from '@heroui/tooltip'`,
    `import { type Tooltip, Chip } from '@heroui/react'`,
    `import { TooltipProps, PopoverContent, DropdownMenu } from '@heroui/react'`,
    `import { DiscordButton } from './DiscordButton'`,
    `import { KunUser } from '~/components/kun/floating-card/KunUser'`,
    `// 需要 Tooltip 包裹客户端组件时, 整段必须落在客户端边界内`
  ])('不报: %s', (source) => {
    expect(findOverlayUsages(source)).toEqual([])
  })
})

describe('@heroui 导入检测', () => {
  it.each([
    "import { Card } from '@heroui/react'",
    "import { Chip } from '@heroui/chip'",
    "export { Divider } from '@heroui/react'",
    "const load = () => import('@heroui/modal')",
    "import { type CardProps, Card } from '@heroui/react'"
  ])('报: %s', (source) => {
    expect(findHeroUIImports(source)).toHaveLength(1)
  })

  it.each([
    "import { Card } from '~/components/ui/Card'",
    "import type { CardProps } from '@heroui/react'",
    "export const hint = '@heroui/react'"
  ])('不报: %s', (source) => {
    expect(findHeroUIImports(source)).toEqual([])
  })
})

describe('按子元素类型认子项的 components/ui 模块检测', () => {
  it.each([
    "import { Tabs, Tab } from '~/components/ui/Tabs'",
    "import { Table } from '../ui/Table'",
    "import { Listbox, ListboxItem } from '~/components/ui/Listbox'",
    "import { Autocomplete } from '~/components/ui/Autocomplete'",
    "import { DropdownMenu } from '~/components/ui/Dropdown'",
    "export { PopoverContent } from '~/components/ui/Popover'",
    "const load = () => import('~/components/ui/Tabs')"
  ])('报: %s', (source) => {
    expect(findChildTypedUiImports(source)).toHaveLength(1)
  })

  it.each([
    "import { Card } from '~/components/ui/Card'",
    "import { Switch } from '~/components/ui/Switch'",
    "import { Pagination } from '~/components/ui/Pagination'",
    "import { Navbar, NavbarItem } from '~/components/ui/Navbar'",
    "import type { Tabs } from '~/components/ui/Tabs'",
    "import { PatchHeaderTabs } from '~/components/patch/header/Tabs'",
    "import { Tabs } from './Tabs'"
  ])('不报: %s', (source) => {
    expect(findChildTypedUiImports(source)).toEqual([])
  })
})

describe('服务端图里的 HeroUI 用法', () => {
  const rel = serverModules.map((file) => relative(repoRoot, file))

  it('图确实走出来了', () => {
    // ~/ 别名解析失效时相对路径照样工作, 图会塌到只剩 app/ 自己; 这两个组件只经别名可达
    expect(rel).toContain('components/home/hero/HomeHero.tsx')
    expect(rel).toContain('components/user/Profile.tsx')
    expect(
      rel.filter((file) => file.endsWith('.tsx')).length
    ).toBeGreaterThanOrEqual(80)
    // 放行表里的模块确实在图里, 不是一条没人走的放行
    for (const file of Object.keys(HEROUI_ALLOWED_IN_SERVER_GRAPH)) {
      expect(rel).toContain(file)
    }
    // 'use client' 的入口与模块不在图里
    expect(rel).not.toContain('app/providers.tsx')
    expect(rel).not.toContain('components/home/hero/DiscordButton.tsx')
  })

  it('没有函数值的 as', () => {
    expect(violationsOf(findFunctionValuedAs)).toEqual([])
  })

  it('不导入靠 cloneElement 注入 trigger 的浮层', () => {
    expect(violationsOf(findOverlayUsages)).toEqual([])
  })

  it('不导入按子元素类型认子项的 components/ui 模块', () => {
    expect(violationsOf(findChildTypedUiImports)).toEqual([])
  })

  it('不直接导入 @heroui/*', () => {
    const violations = serverModules.flatMap((file) => {
      const allowed =
        HEROUI_ALLOWED_IN_SERVER_GRAPH[relative(repoRoot, file)] ?? []
      return findHeroUIImports(readSource(file))
        .filter((specifier) => !allowed.includes(specifier))
        .map((specifier) => `${specifier}\n    ${describeChain(file)}`)
    })
    expect(violations).toEqual([])
    // 例外确实还在用, 不是一条没人走的放行
    expect(
      findHeroUIImports(readSource(join(repoRoot, 'utils/cn.ts')))
    ).toEqual(['@heroui/theme'])
  })
})
