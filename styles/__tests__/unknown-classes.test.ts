import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { __unstable__loadDesignSystem } from 'tailwindcss'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { repoRoot } from '~/__tests__/importGraph'

// Tailwind 不认识的类名写了等于没写, 构建、类型检查与 lint 都不报 (UIKIT-7: 调用点上攒下 8 处,
// 多是从 shadcn 或 v2 的片段带来的名字, 其中一处让焦点环一直没有用上写明的颜色)。这里把源码里写在
// 类名位置上的字符串取出来, 交给站点入口的设计系统逐个求值, 求不出 CSS 的就红。
// 认得的位置: 名字以 class / classes / className(s) / CLASS_NAME(S) 结尾的 JSX 属性、对象键、变量与赋值目标
// (含它们里面的条件表达式、嵌套对象与函数返回值), 以及 cn() / clsx() 的实参。
// 拼接出来的半截名字与名字看不出是类名的色表 (如 { color: '…' }) 不判。
// 变红时先改成 Tailwind 或主题层里有的名字; 只给脚本或样式表当标记用的才进下面的名单。
// 这个文件也在 Tailwind 的源码扫描范围里: 夹具只写站点本来就在用的类名与不存在的类名
const SOURCE_DIRS = [
  'app',
  'components',
  'hooks',
  'utils',
  'lib',
  'store',
  'constants',
  'config',
  'server'
]

// 冻结的 v2 类名表不判: 里面有几个 v2 自己就写错的名字, 表不手改
const FROZEN_DIR = join('components', 'ui', 'v2') + sep

// 不认识也留着的, 键是「文件 类名」。与扫描结果逐项相等: 改掉一处就要从这里删掉
const KNOWN_UNKNOWN: Record<string, string> = {
  'components/doc/Sidebar.tsx kun-scroll-nav': '标记类, 没有样式',
  'components/kun/editor/MarkdownEditor.tsx kun-editor': '标记类, 没有样式',
  'server/render/remarkKunLink.ts place-content-inherit':
    '照抄 v2 Card 的输出。改它要递增 introduction profile 的版本、全部简介重新渲染, 等下次真要改这段输出时一起删',
  'server/render/remarkKunLink.ts align-items-inherit': '同上'
}

const CLASS_POSITION_NAME = /class(es|_?names?)?$/i
const CLASS_CALLEES = new Set(['cn', 'clsx'])
// 给 group-* / peer-* 变体当锚点的标记类, 自己不生成 CSS
const VARIANT_ANCHOR = /^(group|peer)(\/|$)/

const isComparison = (node: ts.BinaryExpression) =>
  [
    ts.SyntaxKind.EqualsEqualsEqualsToken,
    ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ts.SyntaxKind.EqualsEqualsToken,
    ts.SyntaxKind.ExclamationEqualsToken
  ].includes(node.operatorToken.kind)

const namesClass = (name: ts.Node) =>
  ts.isPropertyAccessExpression(name)
    ? CLASS_POSITION_NAME.test(name.name.text)
    : ts.isIdentifier(name) && CLASS_POSITION_NAME.test(name.text)

const isClassPosition = (literal: ts.Node) => {
  for (
    let child = literal, parent = literal.parent;
    parent;
    child = parent, parent = parent.parent
  ) {
    // 比较的操作数、条件与下标不是类名
    if (
      (ts.isBinaryExpression(parent) && isComparison(parent)) ||
      (ts.isConditionalExpression(parent) && parent.condition === child) ||
      (ts.isElementAccessExpression(parent) &&
        parent.argumentExpression === child) ||
      (ts.isCaseClause(parent) && parent.expression === child)
    ) {
      return false
    }
    if (ts.isCallExpression(parent)) {
      const callee = parent.expression
      if (ts.isIdentifier(callee) && CLASS_CALLEES.has(callee.text)) {
        return true
      }
      // [...].join(' ') 里的照样算, 别的调用的实参不知道是什么
      if (
        !ts.isPropertyAccessExpression(callee) ||
        callee.name.text !== 'join' ||
        callee !== child
      ) {
        return false
      }
    }
    if (ts.isJsxAttribute(parent)) {
      return namesClass(parent.name)
    }
    if (ts.isJsxElement(parent) || ts.isJsxSelfClosingElement(parent)) {
      return false
    }
    if (
      (ts.isPropertyAssignment(parent) ||
        ts.isVariableDeclaration(parent) ||
        ts.isFunctionDeclaration(parent)) &&
      parent.name &&
      namesClass(parent.name)
    ) {
      return true
    }
    if (
      ts.isBinaryExpression(parent) &&
      parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      parent.right === child
    ) {
      return namesClass(parent.left)
    }
  }
  return false
}

// 模板字符串挨着 ${} 的那一截可能只是半个名字, 不取
const tokensOf = (node: ts.Node) => {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text.split(/\s+/).filter(Boolean)
  }
  if (
    !ts.isTemplateHead(node) &&
    !ts.isTemplateMiddle(node) &&
    !ts.isTemplateTail(node)
  ) {
    return []
  }
  const tokens = node.text.split(/\s+/)
  return tokens
    .slice(
      ts.isTemplateHead(node) ? 0 : 1,
      ts.isTemplateTail(node) ? tokens.length : -1
    )
    .filter(Boolean)
}

const collectClasses = (file: string, text: string) => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const found: { file: string; line: number; name: string }[] = []
  const visit = (node: ts.Node) => {
    const tokens = tokensOf(node)
    if (tokens.length > 0 && isClassPosition(node)) {
      const at = source.getLineAndCharacterOfPosition(node.getStart(source))
      found.push(...tokens.map((name) => ({ file, line: at.line + 1, name })))
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

const scanSources = () =>
  SOURCE_DIRS.flatMap((dir) =>
    readdirSync(join(repoRoot, dir), { recursive: true, encoding: 'utf-8' })
      .filter((entry) => /\.tsx?$/.test(entry) && !entry.includes('__tests__'))
      .map((entry) => join(repoRoot, dir, entry))
      .filter((path) => !relative(repoRoot, path).startsWith(FROZEN_DIR))
      .flatMap((path) =>
        collectClasses(
          relative(repoRoot, path).split(sep).join('/'),
          readFileSync(path, 'utf-8')
        )
      )
  )

// 站点自己的样式表里定义的类 (kun-prose 一类) 不归 Tailwind 管, 也算认识
const classesInStylesheets = () =>
  new Set(
    readdirSync(join(repoRoot, 'styles'))
      .filter((name) => name.endsWith('.css'))
      .flatMap((name) => [
        ...readFileSync(join(repoRoot, 'styles', name), 'utf-8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .matchAll(/\.((?:data-)?kun-[\w-]+)/g)
      ])
      .map(([, name]) => name)
  )

const loadUnknownFilter = async () => {
  const entry = join(repoRoot, 'styles/index.css')
  const designSystem = await __unstable__loadDesignSystem(
    readFileSync(entry, 'utf-8'),
    {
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
    }
  )
  const own = classesInStylesheets()
  return (names: string[]) => {
    const unique = [...new Set(names)].filter(
      (name) => !VARIANT_ANCHOR.test(name) && !own.has(name)
    )
    const css = designSystem.candidatesToCss(unique)
    return new Set(unique.filter((_, index) => css[index] === null))
  }
}

describe('源码里的类名 Tailwind 都认识', () => {
  it('写在类名位置上的名字都能求出 CSS, 例外逐项登记', async () => {
    const classes = scanSources()
    // 扫描确实走过了源码 (不是因为什么都没取到才通过)
    expect(new Set(classes.map(({ name }) => name)).size).toBeGreaterThan(500)

    const unknownOf = await loadUnknownFilter()
    const unknown = unknownOf(classes.map(({ name }) => name))
    const hits = classes.filter(({ name }) => unknown.has(name))

    expect(
      hits
        .filter(({ file, name }) => !(`${file} ${name}` in KNOWN_UNKNOWN))
        .map(({ file, line, name }) => `${file}:${line} ${name}`)
    ).toEqual([])
    const present = new Set(hits.map(({ file, name }) => `${file} ${name}`))
    expect(
      Object.keys(KNOWN_UNKNOWN).filter((key) => !present.has(key))
    ).toEqual([])
  }, 60_000)

  it('认得各种写法里的坏名字, 不把别的字符串当类名 (上一条的断言有牙)', async () => {
    const unknownOf = await loadUnknownFilter()
    const badIn = (code: string) => [
      ...unknownOf(collectClasses('x.tsx', code).map(({ name }) => name))
    ]

    for (const code of [
      `<p className="flex bad-name" />`,
      `<p className={open ? 'flex' : 'bad-name'} />`,
      `<p className={\`flex bad-name \${size}\`} />`,
      `<p className={cn('flex', open && 'bad-name')} />`,
      `<Input classNames={{ base: 'flex', input: ['bad-name'] }} />`,
      `<User avatarProps={{ className: 'flex bad-name' }} />`,
      `const CARD_CLASS_NAME = ['flex', 'bad-name'].join(' ')`,
      `const toneClass = (k) => { switch (k) { case 'no': return 'bad-name' } }`,
      `function toneClass() { return 'bad-name' }`,
      `dom.className = 'flex bad-name'`
    ]) {
      expect(badIn(code), code).toEqual(['bad-name'])
    }
    for (const code of [
      `<p title="bad-name" className="group/card flex kun-prose" />`,
      `<p className={kind === 'bad-name' ? 'flex' : MAP['bad-name']} />`,
      `<p className={\`flex bad-\${size}\`} />`,
      `<p className={pick('bad-name')} />`,
      `const toneClass = (k) => { switch (k) { case 'bad-name': return 'flex' } }`,
      `const classify = () => 'bad-name'`
    ]) {
      expect(badIn(code), code).toEqual([])
    }
  }, 60_000)
})
