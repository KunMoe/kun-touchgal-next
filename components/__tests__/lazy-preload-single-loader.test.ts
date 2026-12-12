import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { repoRoot, resolveSpecifier } from '~/__tests__/importGraph'

// 按需加载的模块, 预热与渲染要共用同一处 import()。同一个模块既写在 dynamic() / lazy() 的实参里、又在
// 别处写一个裸的 import() 预热时, Turbopack 把它编成两个入口变体 (组件代码各一份): 预热拉下来的那一份
// 渲染时用不上, 点击之后还要再取一次。即使共用了, 经 Suspense 读已经到了的模块也要等满 300ms 的揭示
// 节流 (见 components/kun/lazy/kunLazy.tsx), 所以交互之后才挂载的组件用 kunLazy。
// 全仓扫 app/ components/ hooks/ 里每一处字面量的 import(), 按解析后的模块归组, 不写死文件清单:
// R1 同一个模块不得既在 dynamic() / lazy() 的实参里、又在实参外被 import()
// R2 经 kunLazy 加载的模块, 全仓只有 kunLazy 实参里那一处 import(); 这处 import() 要就地写在实参里
// R3 写着 kunLazy 的文件自己不静态导入它懒加载的模块 (分块会并回这个文件所在的入口)
// 不要求「每个模块全仓只有一处 import()」: 灯箱 (3 处)、Plyr (2 处) 各有几个互不相干的 dynamic()
const SCAN_DIRS = ['app', 'components', 'hooks']

// R1 的存量, 只减不增。名单与扫描结果逐项相等: 修掉一个就要从这里删掉
const R1_KNOWN = [
  // 评分分布图要不要懒加载等 C61 的裁定, 裁定之前不动
  'components/patch/header/RatingDistributionChart.tsx'
]

type ImportContext = 'suspense' | 'kunLazy' | 'bare'

interface DynamicImport {
  file: string
  module: string
  context: ImportContext
}

const listSourceFiles = (dir: string) =>
  readdirSync(join(repoRoot, dir), { recursive: true, encoding: 'utf-8' })
    .filter(
      (entry) =>
        /\.tsx?$/.test(entry) &&
        !entry.endsWith('.d.ts') &&
        !entry.includes('__tests__')
    )
    .map((entry) => join(repoRoot, dir, entry))

const calleeName = (call: ts.CallExpression) =>
  ts.isIdentifier(call.expression)
    ? call.expression.text
    : ts.isPropertyAccessExpression(call.expression)
      ? call.expression.name.text
      : null

// import() 落在谁的实参里: 沿父节点往上找最近的 dynamic / lazy / kunLazy 调用 (写在被调用者一侧的不算,
// 例如 import('x').then(…) 里的 then)
const contextOf = (node: ts.Node): ImportContext => {
  for (
    let child = node, parent = node.parent;
    parent;
    child = parent, parent = parent.parent
  ) {
    if (
      !ts.isCallExpression(parent) ||
      !parent.arguments.some((argument) => argument === child)
    ) {
      continue
    }
    const name = calleeName(parent)
    if (name === 'dynamic' || name === 'lazy') {
      return 'suspense'
    }
    if (name === 'kunLazy') {
      return 'kunLazy'
    }
  }
  return 'bare'
}

const isDynamicImport = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) &&
  node.expression.kind === ts.SyntaxKind.ImportKeyword &&
  node.arguments.length === 1 &&
  ts.isStringLiteralLike(node.arguments[0])

const containsDynamicImport = (node: ts.Node): boolean =>
  isDynamicImport(node) ||
  !!ts.forEachChild(node, (child) => containsDynamicImport(child) || undefined)

// 静态的值导入与转出指向的说明符; import type 与全是 type 的具名导入不产生运行时代码, 不算
const staticValueSpecifier = (statement: ts.Statement) => {
  if (ts.isExportDeclaration(statement)) {
    return statement.isTypeOnly ? undefined : statement.moduleSpecifier
  }
  if (!ts.isImportDeclaration(statement)) {
    return undefined
  }
  const clause = statement.importClause
  const named =
    clause?.namedBindings && ts.isNamedImports(clause.namedBindings)
      ? clause.namedBindings.elements
      : null
  const isTypeOnly =
    !!clause &&
    (clause.isTypeOnly ||
      (!clause.name &&
        !!named &&
        named.length > 0 &&
        named.every((element) => element.isTypeOnly)))
  return isTypeOnly ? undefined : statement.moduleSpecifier
}

const scanSources = () => {
  const imports: DynamicImport[] = []
  // 文件 → 它静态值导入的仓内模块
  const staticImports = new Map<string, Set<string>>()
  // 实参里没有就地写 import() 的 kunLazy 调用所在的文件
  const indirectHolders: string[] = []
  for (const file of SCAN_DIRS.flatMap(listSourceFiles)) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf-8'),
      ts.ScriptTarget.Latest,
      true
    )
    const fileName = relative(repoRoot, file)
    // 裸包名 (node_modules) 解析为 null, 不在这几条的范围内
    const resolve = (specifier: ts.Expression | undefined) => {
      const resolved =
        specifier && ts.isStringLiteralLike(specifier)
          ? resolveSpecifier(specifier.text, file)
          : null
      return resolved ? relative(repoRoot, resolved) : null
    }

    const statics = new Set<string>()
    for (const statement of source.statements) {
      const target = resolve(staticValueSpecifier(statement))
      if (target) {
        statics.add(target)
      }
    }
    staticImports.set(fileName, statics)

    const visit = (node: ts.Node) => {
      if (isDynamicImport(node)) {
        const target = resolve(node.arguments[0])
        if (target) {
          imports.push({
            file: fileName,
            module: target,
            context: contextOf(node)
          })
        }
      } else if (
        ts.isCallExpression(node) &&
        calleeName(node) === 'kunLazy' &&
        !node.arguments.some(containsDynamicImport)
      ) {
        indirectHolders.push(fileName)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  return { imports, staticImports, indirectHolders }
}

const { imports, staticImports, indirectHolders } = scanSources()
const byModule = Map.groupBy(imports, (entry) => entry.module)

describe('按需加载的模块预热与渲染共用同一处 import()', () => {
  // 反静默: 扫描确实走到了三种写法, ~/ 别名解析得出, 值导入与类型导入分得开
  it('扫描认得出 dynamic / lazy、kunLazy 与裸的 import()', () => {
    const count = (context: ImportContext) =>
      imports.filter((entry) => entry.context === context).length
    expect(count('suspense')).toBeGreaterThan(10)
    expect(count('kunLazy')).toBeGreaterThan(0)
    expect(count('bare')).toBeGreaterThan(5)
    expect(
      byModule.get('components/edit/rewrite/RewritePatchBanner.tsx')
    ).toEqual([
      {
        file: 'components/patch/header/EditBanner.tsx',
        module: 'components/edit/rewrite/RewritePatchBanner.tsx',
        context: 'kunLazy'
      }
    ])
    const statics = staticImports.get('components/patch/header/EditBanner.tsx')
    expect(statics).toContain('components/kun/lazy/kunLazy.tsx')
    expect(statics).not.toContain('types/api/patch.ts')
  })

  it('R1: 没有新的「dynamic / lazy 实参里一处、实参外再一处」', () => {
    const violations = [...byModule]
      .filter(
        ([, entries]) =>
          entries.some((entry) => entry.context === 'suspense') &&
          entries.some((entry) => entry.context === 'bare')
      )
      .map(([module]) => module)
      .sort()
    expect(violations).toEqual(R1_KNOWN)
  })

  it('R2: 经 kunLazy 加载的模块全仓只有那一处 import()', () => {
    const violations = [...byModule]
      .filter(
        ([, entries]) =>
          entries.some((entry) => entry.context === 'kunLazy') &&
          entries.length > 1
      )
      .map(([module, entries]) => ({
        module,
        files: entries.map((entry) => entry.file)
      }))
    expect(violations).toEqual([])
    // 写成 kunLazy(load) 时扫描认不出它加载的是哪个模块, 上面这条与 R3 就管不到它
    expect(indirectHolders).toEqual([])
  })

  it('R3: 写着 kunLazy 的文件不静态导入它懒加载的模块', () => {
    const violations = imports.filter(
      (entry) =>
        entry.context === 'kunLazy' &&
        staticImports.get(entry.file)?.has(entry.module)
    )
    expect(violations).toEqual([])
  })
})
