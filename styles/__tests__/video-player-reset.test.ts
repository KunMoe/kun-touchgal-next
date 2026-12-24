import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

// 视频播放器 (Video.js 的皮肤) 长在正文容器里: 简介的 .kun-prose, 编辑器的 .milkdown。皮肤的样式整份在
// @layer 里, 这两份正文规则不分层, 不分层的规则不论特异性都赢。styles/video-player.css 里有一条复位,
// 把正文规则点名的元素在播放器之内退回分层的结果 (all: revert-layer)。它靠两个前提, 都在这里守:
// 1. 复位的元素表盖住正文规则点名的每一种元素。给 prose.css / editor.css 加了新元素的规则而没进表,
//    那种元素在播放器里 (出错对话框、菜单) 就会被排成正文的样子
// 2. 复位的选择器特异性高于每一条正文规则 (它把类名写了三遍)
// 皮肤的样式表确实整份分层, 由 components/kun/milkdown/plugins/components/__tests__/videoVendorContract.test.ts 守
const stylesDir = fileURLToPath(new URL('../', import.meta.url))
const parse = (file: string) =>
  postcss.parse(readFileSync(join(stylesDir, file), 'utf-8'))

// 伪类的实参留着 (:has(> img)、:not(pre) 里的元素也是点名), 只有 :nth-*(even) 的实参不是选择器
const stripNonTypes = (selector: string) =>
  selector
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/:nth-[\w-]+\([^)]*\)/g, ' ')
    .replace(/[.#][\w-]+/g, ' ')
    .replace(/::?[\w-]+/g, ' ')

const typeSelectorsOf = (selector: string) =>
  stripNonTypes(selector).match(/[a-z][a-z0-9]*/g) ?? []

// 特异性里「类」那一档的个数: 类、属性、伪类各算一个; :not / :is / :has 自己不算 (算实参), :where 恒为 0
const classLevelOf = (selector: string) =>
  (selector.match(/\.[\w-]+/g)?.length ?? 0) +
  (selector.match(/\[[^\]]*\]/g)?.length ?? 0) +
  (selector.match(/(?<!:):(?!not\b|is\b|has\b|where\b)[\w-]+/g)?.length ?? 0)

const proseSelectors = ['prose.css', 'editor.css'].flatMap((file) => {
  const selectors: string[] = []
  parse(file).walkRules((rule) => {
    selectors.push(...rule.selectors)
  })
  return selectors.map((selector) => ({ file, selector }))
})

const resetRules: postcss.Rule[] = []
parse('video-player.css').walkRules((rule) => {
  if (
    rule.some(
      (node) =>
        node.type === 'decl' &&
        node.prop === 'all' &&
        node.value === 'revert-layer'
    )
  ) {
    resetRules.push(rule)
  }
})

describe('播放器里的正文规则复位', () => {
  it('video-player.css 里只有一条 all: revert-layer, 写成「播放器类名 + :is(元素表)」', () => {
    expect(resetRules).toHaveLength(1)
    expect(resetRules[0].selector.replace(/\s+/g, ' ')).toMatch(
      /^(?:\.kun-video-player){3} :is\([a-z0-9, ]+\)$/
    )
    // 不分层: 放进 @layer 就压不过正文规则了
    expect(resetRules[0].parent?.type).toBe('root')
  })

  it('元素表盖住 prose.css 与 editor.css 点名的每一种元素', () => {
    const reset = new Set(typeSelectorsOf(resetRules[0].selector))
    expect(proseSelectors.length).toBeGreaterThan(40)

    const missing = proseSelectors.flatMap(({ file, selector }) =>
      typeSelectorsOf(selector)
        .filter((type) => !reset.has(type))
        .map((type) => `${file}: ${selector} -> ${type}`)
    )

    expect(missing).toEqual([])
  })

  // 只看点了元素名的规则: 纯类名的规则 (.ProseMirror 的占位文字、标题锚点) 选不中播放器里的东西
  it('没有哪条点名元素的正文规则特异性追得上它 (类一档不到三个)', () => {
    const tooSpecific = proseSelectors
      .filter(
        ({ selector }) =>
          typeSelectorsOf(selector).length > 0 && classLevelOf(selector) >= 3
      )
      .map(({ file, selector }) => `${file}: ${selector}`)

    expect(tooSpecific).toEqual([])
  })

  it('读元素与算特异性的两个小函数认得正文规则里出现的写法', () => {
    expect(typeSelectorsOf('.kun-prose p:has(> img)')).toEqual(['p', 'img'])
    expect(typeSelectorsOf('.milkdown :not(pre) > code')).toEqual([
      'pre',
      'code'
    ])
    expect(typeSelectorsOf('.milkdown table tr:nth-child(even)')).toEqual([
      'table',
      'tr'
    ])
    expect(typeSelectorsOf(".milkdown img[alt='Sticker']")).toEqual(['img'])
    expect(
      typeSelectorsOf('.milkdown .ProseMirror[data-placeholder]::before')
    ).toEqual([])

    expect(classLevelOf('.kun-prose tr:last-child td')).toBe(2)
    expect(classLevelOf('.milkdown :not(pre) > code')).toBe(1)
    expect(classLevelOf(".milkdown img[alt='Sticker']")).toBe(2)
    expect(
      classLevelOf('.milkdown .ProseMirror[data-placeholder]::before')
    ).toBe(3)
  })
})
