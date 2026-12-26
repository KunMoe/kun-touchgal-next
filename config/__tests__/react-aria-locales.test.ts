import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import {
  KUN_REACT_ARIA_LOCALES,
  kunReactAriaLocaleRules
} from '~/config/react-aria-locales'
import nextConfig from '~/next.config'
import { KUN_UNTRIMMED_LOCALE_MARKER } from '~/scripts/release/verify'

// next.config.ts 的第一行导入会读 .env 并校验, 缺 .env 就 process.exit: 换成空模块, 这里只看它导出的对象
vi.mock('~/validations/dotenv-check', () => ({}))

const require = createRequire(import.meta.url)

const PACKAGES = [
  'react-aria',
  'react-stately',
  'react-aria-components'
] as const

const packageRoot = (name: string) => {
  const marker = `${path.sep}node_modules${path.sep}${name}${path.sep}`
  const entry = fs.realpathSync(require.resolve(name))
  return entry.slice(0, entry.lastIndexOf(marker) + marker.length - 1)
}

// 组件取文案的入口都叫 intlStrings, 逐个语言静态导入字典文件: 从它们的导入出发, 得到的正是会被打进包的
// 那些文件。返回的路径从包名起 (react-aria/dist/…): 规则的 glob 以 **/ 开头, 而真实路径里有 .pnpm,
// matchesGlob 的 ** 不进点开头的目录 (Turbopack 的进, 由构建后的自检证明)
const listDictionaries = (name: string) => {
  const root = packageRoot(name)
  const dictionaries: { file: string; relative: string }[] = []
  let entries = 0
  for (const at of fs.readdirSync(path.join(root, 'dist'), {
    recursive: true,
    encoding: 'utf8'
  })) {
    if (path.basename(at) !== 'intlStrings.mjs') {
      continue
    }
    entries += 1
    const entry = path.join(root, 'dist', at)
    for (const [, specifier] of fs
      .readFileSync(entry, 'utf8')
      .matchAll(/^import .+ from "(.+)";$/gm)) {
      const file = path.resolve(path.dirname(entry), specifier)
      dictionaries.push({
        file,
        relative: path.posix.join(name, path.relative(root, file))
      })
    }
  }
  return { entries, dictionaries }
}

const [[glob, rule], ...otherRules] = Object.entries(kunReactAriaLocaleRules)
const loaderItem = (
  rule as {
    loaders: [{ loader: string; options: { locales: string[] } }]
  }
).loaders[0]

const runLoader = (file: string) =>
  (
    require(loaderItem.loader) as (
      this: { resourcePath: string; getOptions: () => object },
      source: string
    ) => string
  ).call(
    { resourcePath: file, getOptions: () => loaderItem.options },
    fs.readFileSync(file, 'utf8')
  )

describe('react-aria 的读屏文案只留站点用的语言', () => {
  it('next.config.ts 接着这组规则', () => {
    expect(otherRules).toEqual([])
    expect(nextConfig.turbopack?.rules).toMatchObject(kunReactAriaLocaleRules)
  })

  // en-US 是 react-aria 的兜底语言, 不许从名单里拿掉
  it('留下的是 zh-CN 与 en-US', () => {
    expect([...KUN_REACT_ARIA_LOCALES].sort()).toEqual(['en-US', 'zh-CN'])
  })

  it.each(PACKAGES)(
    '%s 的每份字典都被规则匹配, 裁过之后只剩名单里的',
    (name) => {
      const { entries, dictionaries } = listDictionaries(name)
      // 一份都没找到就是上游换了布局, 下面的断言会空转
      expect(entries).toBeGreaterThan(0)
      expect(dictionaries.length).toBeGreaterThanOrEqual(entries * 30)

      expect(
        dictionaries
          .map(({ relative }) => relative)
          .filter((relative) => !path.posix.matchesGlob(relative, glob))
      ).toEqual([])

      const kept = new Set(
        dictionaries
          .filter(({ file }) => runLoader(file) !== 'export default undefined;')
          .map(({ file }) => path.basename(file, '.mjs'))
      )
      expect([...kept].sort()).toEqual([...KUN_REACT_ARIA_LOCALES].sort())
    }
  )

  // 构建后的自检在客户端分块里找的就是这个词: 上游改了译文, 那一项就什么都找不到、恒通过
  it('自检找的词是弹层字典里现在的俄语文案', async () => {
    const overlays = listDictionaries('react-aria').dictionaries.find(
      ({ relative }) => relative.endsWith('/overlays/ru-RU.mjs')
    )
    const { default: strings } = (await import(
      pathToFileURL(overlays?.file ?? '').href
    )) as { default: { dismiss: string } }
    expect(strings.dismiss).toBe(KUN_UNTRIMMED_LOCALE_MARKER)
  })
})
