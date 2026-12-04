import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// 高级筛选面板默认收起, 静态导入下拉 (components/ui/Select, 即 HeroUI 的 Select) 会把
// Select / Listbox / 虚拟列表约 22KB gz 打进 /galgame、/search、/tag/[id]、/company/[id] 的首屏入口.
// 退回静态导入、拆开 import() 或去掉 startTransition 都会复发。HeroUI 的 Select 只许
// components/ui/Select.tsx 导入 (kun/inv-heroui-01), 所以这里只需盯住这一个模块
const readSource = (file: string) =>
  readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf-8')

const filterBar = readSource('../FilterBar.tsx')
const panel = readSource('../AdvancedFilterPanel.tsx')

describe('高级筛选面板按需加载', () => {
  it('FilterBar 不静态导入下拉与面板模块', () => {
    expect(filterBar).not.toMatch(
      /^import (?!type ).*from '(?:~\/components|\.\.)\/ui\/Select'/m
    )
    expect(filterBar).not.toMatch(
      /^import (?!type ).*from '\.\/AdvancedFilterPanel'/m
    )
  })

  it('FilterBar 经 next/dynamic 与共用的 import() 加载面板', () => {
    expect(filterBar).toMatch(/from 'next\/dynamic'/)
    expect(filterBar).toContain(
      "const loadAdvancedFilterPanel = () => import('./AdvancedFilterPanel')"
    )
    expect(filterBar).toMatch(/dynamic\(\s*\(\) => loadAdvancedFilterPanel\(\)/)
    expect(filterBar).toMatch(/void loadAdvancedFilterPanel\(\)/)
  })

  it('面板挂载放在 startTransition 里', () => {
    expect(filterBar).toMatch(
      /startTransition\(\(\) => \{\s*setShowAdvancedFilters\(/
    )
  })

  it('下拉只在面板模块里', () => {
    expect(panel).toMatch(
      /^import (?!type ).*from '(?:~\/components|\.\.)\/ui\/Select'/m
    )
  })
})
