import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import vitestConfig from '~/vitest.config'
import { repoRoot, resolveSpecifier } from './importGraph'

// vi.mock 的目标是一个字符串: tsc 不检查它, vitest 按解析后的模块 id 匹配。被 mock 的模块
// 改名或搬走之后, 留在测试里的旧路径照样通过, 只是什么也拦不住——用例静默打到真实实现
// (T78)。这里要求每个指向仓库内部的目标都解析得到文件; 搬模块时不留转出垫片, 漏改的
// mock 才会表现成「路径不存在」落到这里。
const MOCK_TARGET =
  /\bvi\.(?:mock|doMock|unmock)\(\s*(?:import\(\s*)?(['"])([^'"\n]+)\1/g

const collectMockTargets = (source: string) =>
  [...source.matchAll(MOCK_TARGET)].map((match) => match[2])

// 扫描面就是 vitest 会跑的那批文件: 两边用同一份 include / exclude, 不另抄目录表
const testFiles = globSync(vitestConfig.test!.include!, {
  cwd: repoRoot,
  exclude: vitestConfig.test!.exclude!
})

const targets = testFiles.flatMap((file) =>
  collectMockTargets(readFileSync(join(repoRoot, file), 'utf-8'))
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
  it('抓得到三种调用与跨行、import() 两种写法', () => {
    expect(
      collectMockTargets(
        [
          `${VI}.mock('~/a', () => ({}))`,
          `${VI}.doMock("~/b")`,
          `${VI}.unmock('./c')`,
          `${VI}.mock(\n  '~/d',\n  () => ({})\n)`,
          `${VI}.mock(import('~/e'), async (importOriginal) => ({}))`,
          `${VI}.mock('next/headers')`
        ].join('\n')
      )
    ).toEqual(['~/a', '~/b', './c', '~/d', '~/e', 'next/headers'])
  })

  // 目标是变量或模板串时没有字面量可查, 这里不认; 全仓没有这种写法
  it('不把别的调用当成 mock', () => {
    expect(
      collectMockTargets(
        [
          `${VI}.mocked(fn)`,
          `${VI}.importActual('~/a')`,
          `mock('~/b')`,
          `${VI}.mock(target)`
        ].join('\n')
      )
    ).toEqual([])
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

  // glob 写错或解析失效时目标数会掉到 0, 上面那条恒绿。当前约 550 个文件、1400 个目标
  it('扫描面非空, 防止静默全绿', () => {
    expect(testFiles.length).toBeGreaterThan(400)
    expect(targets.length).toBeGreaterThan(1000)
  })
})
