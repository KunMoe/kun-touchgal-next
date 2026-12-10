import { createRequire } from 'module'
import { readFileSync, realpathSync } from 'fs'
import { join, sep } from 'path'
import { describe, expect, it } from 'vitest'

// HeroUI 2.8.1 精确钉 2025-06 的 react-aria 拆包, 拆包之间的 caret 会被 pnpm (尤其 dedupe) 解析到
// 2026 年再导出 react-aria / react-stately 单包的壳, 同一模块于是有两份实例、两份全局状态:
// FocusScope 树分裂时 @heroui/use-aria-overlay 认不出 portal 出去的子弹层, 头像菜单里的
// 「网站内容显示」子菜单一打开父菜单就按失焦关闭. pnpm-workspace.yaml 用 overrides 把家族钉成单版本
//
// 过渡期 (components/ui 按族换实现的途中): 换过的族直接用 react-aria-components 单包, 没换的族仍是
// HeroUI 2.8.1 的拆包。两家各有一份实例是这一段的已知状态 (v2 的浮层与单包的浮层互不相认, 所以途中的
// 提交不单独上线)。这里守的是「各自只有一份」: 拆包不许被解析成再导出单包的壳 (v2 的组件会悄悄换到
// 单包的实例上), 单包三件各一个快照、版本与声明一致。HeroUI 2.8.1 删掉之后这份测试整体改写
const root = process.cwd()
const lockfile = readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8')
const snapshots = lockfile.slice(lockfile.indexOf('\nsnapshots:'))

// react-aria 拆包的 exports 不含 ./package.json, 从主入口 realpath 截出 pnpm 实例目录
const packageRoot = (fromDir: string, name: string) => {
  const entry = realpathSync(
    createRequire(join(fromDir, 'package.json')).resolve(name)
  )
  const marker = `${sep}node_modules${sep}${name.split('/').join(sep)}${sep}`
  return entry.slice(0, entry.lastIndexOf(marker) + marker.length - 1)
}

// 项目只声明了 @heroui/react 与 @heroui/theme, 子包不在根 node_modules 里: 从 @heroui/react 出发解析
const heroReact = packageRoot(root, '@heroui/react')

describe('react-aria 家族只有一份实例', () => {
  it('每个 @react-aria / @react-stately / @react-types 包在锁文件里只有一个快照', () => {
    const keys = new Map<string, Set<string>>()
    for (const [, name, key] of snapshots.matchAll(
      /^ {2}'?(@react-(?:aria|stately|types)\/[a-z0-9-]+)@([^:\s']+)'?:/gm
    )) {
      keys.set(name, (keys.get(name) ?? new Set()).add(key))
    }
    const duplicated = [...keys].filter(([, set]) => set.size > 1)
    // 包名带数字的 (@react-aria/i18n) 也要数到
    expect(keys.has('@react-aria/i18n')).toBe(true)
    // @react-types/shared 只有类型: 拆包钉在 3.30.0, 单包三件要更新的版本
    // (pnpm-workspace.yaml 里带父包限定的三条 override)
    expect(duplicated.map(([name]) => name)).toEqual(['@react-types/shared'])
  })

  it('单包三件各一个快照, 版本与 package.json 的声明一致', () => {
    const { dependencies } = JSON.parse(
      readFileSync(join(root, 'package.json'), 'utf8')
    )
    for (const name of [
      'react-aria',
      'react-aria-components',
      'react-stately'
    ]) {
      const versions = [
        ...snapshots.matchAll(new RegExp(`^ {2}'?${name}@([^(:\\s']+)`, 'gm'))
      ].map((match) => match[1])
      expect(versions, name).toEqual([dependencies[name]])
    }
    expect(snapshots).not.toMatch(/^ {2}'?@adobe\/react-spectrum@/m)
  })

  it('拆包没有被解析成再导出单包的壳', () => {
    const splitPackages = snapshots
      .split(/\n(?= {2}\S)/)
      .filter((block) => /^ {2}'?@react-(?:aria|stately)\//.test(block))
    const shells = splitPackages
      .filter((block) =>
        /^ {6}(?:react-aria|react-stately|react-aria-components):/m.test(block)
      )
      .map((block) => block.slice(0, block.indexOf('\n')).trim())
    // 一个拆包都没切出来的话下面的断言是空转
    expect(splitPackages.length).toBeGreaterThan(50)
    expect(shells).toEqual([])
  })

  it('use-aria-overlay 与 <Overlay> 共用同一份 FocusScope', () => {
    const popover = packageRoot(heroReact, '@heroui/popover')
    const overlay = packageRoot(popover, '@heroui/use-aria-overlay')
    const overlays = packageRoot(popover, '@react-aria/overlays')
    expect(packageRoot(overlays, '@react-aria/focus')).toBe(
      packageRoot(overlay, '@react-aria/focus')
    )
  })

  it('useDialog 与 <Overlay> 共用同一份 OverlayContext', () => {
    const popover = packageRoot(heroReact, '@heroui/popover')
    const dialog = packageRoot(popover, '@react-aria/dialog')
    expect(packageRoot(dialog, '@react-aria/overlays')).toBe(
      packageRoot(popover, '@react-aria/overlays')
    )
  })

  it('overrides 与 HeroUI 2.8.1 绑定', () => {
    const { dependencies } = JSON.parse(
      readFileSync(join(root, 'package.json'), 'utf8')
    )
    // 升级 HeroUI 时这里变红: 删掉 pnpm-workspace.yaml 里的整段钉版本, 按新版本发布日期重算
    expect(dependencies['@heroui/react']).toBe('2.8.1')
  })

  // utils/cn.ts 与 styles/tailwind.css 直接用 @heroui/theme, 所以它是声明出来的直接依赖。版本必须
  // 跟着 @heroui/react: 两份 theme 意味着 Tailwind 扫的类名与组件运行时拼的类名来自不同的文件
  it('@heroui/theme 的声明与 @heroui/react 依赖的是同一份', () => {
    const { dependencies } = JSON.parse(
      readFileSync(join(root, 'package.json'), 'utf8')
    )
    const heroReactManifest = JSON.parse(
      readFileSync(join(heroReact, 'package.json'), 'utf8')
    )
    expect(dependencies['@heroui/theme']).toBe(
      heroReactManifest.dependencies['@heroui/theme']
    )
    expect([
      ...snapshots.matchAll(/^ {2}'?@heroui\/theme@[^:\s']+'?:/gm)
    ]).toHaveLength(1)
    expect(packageRoot(root, '@heroui/theme')).toBe(
      packageRoot(heroReact, '@heroui/theme')
    )
  })

  it('HeroUIProvider 显式传 locale="zh-CN"', () => {
    // 单实例后弹层 DismissButton 等读屏文案取 HeroUIProvider 的 locale (默认 en-US), 不再退回浏览器语言
    const source = readFileSync(join(root, 'app/providers.tsx'), 'utf8')
    expect(source).toMatch(/<HeroUIProvider\s[^>]*locale="zh-CN"/)
  })
})
