import { readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/postcss'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

// tools/ 下是独立的工具项目 (组件对照页 tools/ui-gallery 是另一个 Next 项目)。站点的样式入口不排除它时,
// Tailwind 的自动源检测会扫进去, 对照页单元格里只有它自己用的类名 (占位的渐变、固定的宽高) 就生成规则、
// 进了站点的样式表 (实测 12 条)。styles/tailwind.css 用 @source not '../tools' 把它排除在外。
//
// 这里走与 Next 构建相同的管线 (postcss + @tailwindcss/postcss, 扫描基准固定为仓库根), 从插件给出的
// dependency 消息拿到实际扫描过的文件, 断言没有一个在 tools/ 下。断言落在「扫了哪些文件」而不是某个类名上:
// 对照页现在不带站点没有的类名, 以后加的单元格写了什么都一样拦得住, 也不必为测试往源码树里放夹具文件
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const EXCLUSION = /^@source not '\.\.\/tools';\n/m

const scannedFiles = async (entry: string, css: string) => {
  const result = await postcss([tailwindcss({ base: repoRoot })]).process(css, {
    from: join(repoRoot, entry)
  })
  return result.messages
    .filter((message) => message.type === 'dependency')
    .map((message) => relative(repoRoot, String(message.file)))
}

const topDir = (file: string) => file.split(sep)[0]

describe('站点的样式表不收 tools/ 下的类名', () => {
  it('从站点入口编译时, 扫描过的文件没有一个在 tools/ 下', async () => {
    const entry = 'styles/index.css'
    const files = await scannedFiles(
      entry,
      readFileSync(join(repoRoot, entry), 'utf-8')
    )

    // 扫描确实走过了源码 (不是因为什么都没扫才通过)
    expect(files.some((file) => topDir(file) === 'components')).toBe(true)
    expect(files.filter((file) => topDir(file) === 'tools')).toEqual([])
  }, 60_000)

  it('去掉 @source not 那一行就会扫进 tools/ (上一条的断言有牙)', async () => {
    const entry = 'styles/tailwind.css'
    const css = readFileSync(join(repoRoot, entry), 'utf-8').replace(
      /\r\n/g,
      '\n'
    )
    expect(css).toMatch(EXCLUSION)

    const files = await scannedFiles(entry, css.replace(EXCLUSION, ''))
    // tools/ 整个删掉的那一天这里会红: 届时把这个文件与 styles/tailwind.css 里那一行一起删掉
    expect(files.some((file) => topDir(file) === 'tools')).toBe(true)
  }, 60_000)
})
