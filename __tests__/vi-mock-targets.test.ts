import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import vitestConfig from '~/vitest.config'
import { repoRoot, resolveSpecifier } from './importGraph'

// vi.mock 的目标是一个字符串: tsc 不检查它, vitest 按解析后的模块 id 匹配。被 mock 的模块
// 改名或搬走之后, 留在测试里的旧路径照样通过, 只是什么也拦不住——用例静默打到真实实现
// (T78)。这里要求每个指向仓库内部的目标都解析得到文件; 搬模块时不留转出垫片, 漏改的
// mock 才会表现成「路径不存在」落到这里。
const MOCK_CALL = /\bvi\.(?:mock|doMock|unmock|doUnmock)\(\s*/g
const LITERAL_TARGET = /^(?:import\(\s*)?(['"`])([^'"`\n$]+)\1/

// 每个调用的第一个参数: 读得出字面量的进 targets, 读不出的 (变量、带插值的模板串) 进 opaque
const collectMockCalls = (source: string) => {
  const targets: string[] = []
  const opaque: string[] = []
  for (const call of source.matchAll(MOCK_CALL)) {
    const rest = source.slice(call.index + call[0].length)
    const literal = rest.match(LITERAL_TARGET)
    if (literal) {
      targets.push(literal[2])
    } else {
      opaque.push(rest.slice(0, 40).split('\n')[0])
    }
  }
  return { targets, opaque }
}

// 扫描面是 __tests__ 下的全部源文件: 用例之外, 支撑文件里也能写 vi.doMock。排除表用 vitest
// 自己的那一份, 不另抄目录表
const testFiles = globSync('**/__tests__/**/*.{ts,tsx}', {
  cwd: repoRoot,
  exclude: vitestConfig.test!.exclude!
})

const scanned = testFiles.map((file) => ({
  file,
  ...collectMockCalls(readFileSync(join(repoRoot, file), 'utf-8'))
}))

const targets = scanned.flatMap(({ file, targets }) =>
  targets
    .filter((target) => target.startsWith('~/') || target.startsWith('.'))
    .map((target) => ({ file, target }))
)

// 带扩展名的目标 (~/ecosystem.config.cjs 之类) 按原样找文件
const resolves = ({ file, target }: { file: string; target: string }) => {
  const from = join(repoRoot, file)
  if (resolveSpecifier(target, from)) {
    return true
  }
  const exact = target.startsWith('~/')
    ? join(repoRoot, target.slice(2))
    : join(from, '..', target)
  return /\.[cm]?[jt]sx?$/.test(target) && existsSync(exact)
}

// 样例里的调用名是拼出来的: 字面写出来的话, 下面的全仓扫描会把样例当成真的目标
const VI = 'vi'

describe('vi.mock 目标提取', () => {
  it('抓得到四种调用与跨行、import()、反引号三种写法', () => {
    expect(
      collectMockCalls(
        [
          `${VI}.mock('~/a', () => ({}))`,
          `${VI}.doMock("~/b")`,
          `${VI}.unmock('./c')`,
          `${VI}.mock(\n  '~/d',\n  () => ({})\n)`,
          `${VI}.mock(import('~/e'), async (importOriginal) => ({}))`,
          `${VI}.doUnmock('~/f')`,
          `${VI}.mock(\`~/g\`)`,
          `${VI}.mock('next/headers')`
        ].join('\n')
      )
    ).toEqual({
      targets: [
        '~/a',
        '~/b',
        './c',
        '~/d',
        '~/e',
        '~/f',
        '~/g',
        'next/headers'
      ],
      opaque: []
    })
  })

  it('读不出字面量的目标单列出来', () => {
    expect(
      collectMockCalls(
        [`${VI}.mock(target, () => ({}))`, `${VI}.doMock(\`~/\${name}\`)`].join(
          '\n'
        )
      )
    ).toEqual({
      targets: [],
      opaque: ['target, () => ({}))', '`~/${name}`)']
    })
  })

  it('不把别的调用当成 mock', () => {
    expect(
      collectMockCalls(
        [`${VI}.mocked(fn)`, `${VI}.importActual('~/a')`, `mock('~/b')`].join(
          '\n'
        )
      )
    ).toEqual({ targets: [], opaque: [] })
  })
})

describe('vi.mock 的目标都解析得到文件', () => {
  it('仓库内部的目标没有悬空的', () => {
    expect(
      targets
        .filter((entry) => !resolves(entry))
        .map(({ file, target }) => `${file}: ${target}`)
    ).toEqual([])
  })

  // 目标写成变量 (含经 vi.hoisted 转一手的) 或带插值的模板串时, 这里没有路径可查, tsc 也不查
  it('目标都是字面量', () => {
    expect(
      scanned.flatMap(({ file, opaque }) =>
        opaque.map((call) => `${file}: ${call}`)
      )
    ).toEqual([])
  })

  // glob 写错或解析失效时目标数会掉到 0, 上面两条恒绿。当前约 580 个文件、1400 个目标
  it('扫描面非空, 防止静默全绿', () => {
    expect(testFiles.length).toBeGreaterThan(400)
    expect(targets.length).toBeGreaterThan(1000)
  })
})
