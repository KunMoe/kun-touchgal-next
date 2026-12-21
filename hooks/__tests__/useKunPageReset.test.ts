import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { createKunPageReset } from '../useKunPageReset'

describe('createKunPageReset', () => {
  it('同一个 setter 恒返回同一个包装函数, 不同的 setter 各有各的', () => {
    const withPageReset = createKunPageReset(vi.fn())
    const setType = vi.fn<(value: string) => void>()
    const setYears = vi.fn<(value: string[]) => void>()

    expect(withPageReset(setType)).toBe(withPageReset(setType))
    expect(withPageReset(setYears)).not.toBe(withPageReset(setType))
  })

  it('先回到第 1 页, 再把值原样交给 setter', () => {
    const calls: unknown[] = []
    const withPageReset = createKunPageReset((page) => calls.push(page))
    // 搜索页的已选条目传的是函数式更新
    const updater = (prev: string[]) => prev.slice(0, -1)

    withPageReset((value: typeof updater) => calls.push(value))(updater)

    expect(calls).toEqual([1, updater])
  })
})

// 没有 DOM 测试层, memo 有没有命中测不到, 只能盯住交给 FilterBar 的属性: 混进一个就地写的函数、
// 对象或数组, 或者容器又自己写一份 withPageReset, 它就会跟着容器每次重渲染
const containers = [
  '../../components/galgame/Container.tsx',
  '../../components/search/Container.tsx',
  '../../components/tag/detail/Container.tsx',
  '../../components/company/detail/Container.tsx'
]

describe('交给 memo 过的 FilterBar 的属性引用稳定', () => {
  it.each(containers)('%s', (file) => {
    const source = readFileSync(
      fileURLToPath(new URL(file, import.meta.url)),
      'utf-8'
    )
    expect(source).toContain('const withPageReset = useKunPageReset(setPage)')

    const element = /<FilterBar\n([\s\S]*?)\n\s*\/>/.exec(source)?.[1]
    expect(element, '应存在 <FilterBar /> 用法').toBeDefined()

    const values = [...element!.matchAll(/^\s*\w+=\{(.*)\}$/gm)].map(
      (match) => match[1]
    )
    expect(values.length).toBeGreaterThan(0)
    for (const value of values) {
      expect(value).toMatch(/^(?:\w+|withPageReset\(set\w+\))$/)
    }
    // 上面只认得写在一行里的属性: 每一行不是属性就得是注释
    for (const line of element!.split('\n')) {
      expect(line).toMatch(/^\s*(?:\w+=\{.*\}|\/\/.*)$/)
    }
  })
})
