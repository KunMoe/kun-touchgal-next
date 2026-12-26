import { createRequire } from 'module'
import { readFileSync, realpathSync } from 'fs'
import { join, sep } from 'path'
import { describe, expect, it } from 'vitest'

// components/ui 建在 react-aria / react-aria-components / react-stately 三个单包上。react-aria 的
// 焦点作用域、浮层栈、读屏播报区、I18nProvider 的 context 都是模块级的单例: 同一个模块装了两份,
// 两份各管各的 (弹层认不出 portal 出去的子弹层, 读屏文案从两个播报区各念一遍, 外层的 locale 读不到)。
// 这里守的是「每件只有一份, 版本精确等于声明」, 以及间接依赖不会另带一份实现进来
const root = process.cwd()
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const lockfile = readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8')
const snapshots = lockfile.slice(lockfile.indexOf('\nsnapshots:'))

// 只在构建时跑的插件 (next.config.ts 经 config/react-aria-locales.ts 用它裁语言), 不进任何包,
// 谈不上第二份单例
const BUILD_ONLY_PACKAGES = ['@react-aria/optimize-locales-plugin']

const SINGLE_PACKAGES = [
  'react-aria',
  'react-aria-components',
  'react-stately'
] as const

// 有的包 exports 不含 ./package.json, 从主入口 realpath 截出 pnpm 实例目录
const packageRoot = (fromDir: string, name: string) => {
  const entry = realpathSync(
    createRequire(join(fromDir, 'package.json')).resolve(name)
  )
  const marker = `${sep}node_modules${sep}${name.split('/').join(sep)}${sep}`
  return entry.slice(0, entry.lastIndexOf(marker) + marker.length - 1)
}

describe('react-aria 家族只有一份实例', () => {
  it('单包三件精确钉版本, 锁文件里各一个快照且版本等于声明', () => {
    for (const name of SINGLE_PACKAGES) {
      const declared = manifest.dependencies[name]
      // 带 ^ / ~ 的范围会让两次安装解析出不同的小版本, 子依赖再各取一份
      expect(declared, name).toMatch(/^\d+\.\d+\.\d+$/)
      const versions = [
        ...snapshots.matchAll(new RegExp(`^ {2}'?${name}@([^(:\\s']+)`, 'gm'))
      ].map((match) => match[1])
      expect(versions, name).toEqual([declared])
    }
    expect(snapshots).not.toMatch(/^ {2}'?@adobe\/react-spectrum@/m)
  })

  it('锁文件里没有 HeroUI', () => {
    expect(lockfile).not.toMatch(/@heroui\//)
  })

  it('剩下的 @react-aria / @react-stately 拆包都只是转出单包的壳', () => {
    // 2026 年的拆包是从单包转出的壳 (例如 @react-aria/live-announcer 3.5.1 转出
    // react-aria/private/live-announcer), 壳不带实现, 不会多出一份单例。
    // 不是壳的拆包 (旧版本, 自带实现) 混进来就是第二份实例
    const splitPackages = snapshots
      .split(/\n(?= {2}\S)/)
      .filter((block) => /^ {2}'?@react-(?:aria|stately)\//.test(block))
      .filter(
        (block) =>
          !BUILD_ONLY_PACKAGES.some((name) => block.startsWith(`  '${name}@`))
      )
    const names = splitPackages.map((block) =>
      block.slice(0, block.indexOf('\n')).trim()
    )
    const withImplementation = splitPackages
      .filter(
        (block) =>
          !/^ {6}(?:react-aria|react-stately|react-aria-components):/m.test(
            block
          )
      )
      .map((block) => block.slice(0, block.indexOf('\n')).trim())
    // 一个拆包都没切出来的话下面的断言是空转 (KunToaster 直接依赖 @react-aria/live-announcer)
    expect(
      names.some((name) => name.includes('@react-aria/live-announcer@'))
    ).toBe(true)
    expect(withImplementation).toEqual([])
  })

  it('间接依赖解析到的单包与根目录的是同一个目录', () => {
    const expected = Object.fromEntries(
      SINGLE_PACKAGES.map((name) => [name, packageRoot(root, name)])
    )
    const rac = packageRoot(root, 'react-aria-components')
    expect(packageRoot(rac, 'react-aria')).toBe(expected['react-aria'])
    expect(packageRoot(rac, 'react-stately')).toBe(expected['react-stately'])
    // KunToaster 的 announce 与 react-aria 组件内部的播报要落在同一个播报区
    const announcer = packageRoot(root, '@react-aria/live-announcer')
    expect(packageRoot(announcer, 'react-aria')).toBe(expected['react-aria'])
  })

  it('根 Providers 给 react-aria 传 locale="zh-CN"', () => {
    // 不传时 react-aria 服务端按 en-US 渲染、水合后改跟浏览器语言, 数字格式与读屏文案不随站点
    const source = readFileSync(join(root, 'app/providers.tsx'), 'utf8')
    expect(source).toMatch(/<I18nProvider\s[^>]*locale="zh-CN"/)
    expect(source).toMatch(
      /import \{ I18nProvider \} from 'react-aria-components'/
    )
  })
})
