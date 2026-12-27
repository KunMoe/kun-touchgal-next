import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { KunSkipLink } from '~/components/kun/SkipLink'

// 一个页面只能有一个 main, 由根布局给; 页面与嵌套布局再写一个就成了嵌套的 main。
// app/global-error.tsx 顶替根布局渲染, 自己带一个
const root = fileURLToPath(new URL('../..', import.meta.url))
const MAIN_TAG = /<main\b|\brole="main"/g

const files = ['app', 'components'].flatMap((dir) =>
  readdirSync(join(root, dir), { recursive: true, encoding: 'utf-8' })
    .filter((file) => file.endsWith('.tsx') && !file.includes('__tests__'))
    .map((file) => join(dir, file))
)

const layout = readFileSync(join(root, 'app/layout.tsx'), 'utf-8')

describe('main 地标与「跳到正文」', () => {
  it('main 只写在根布局与 global-error', () => {
    const found = files.flatMap((file) =>
      Array.from(
        readFileSync(join(root, file), 'utf-8').matchAll(MAIN_TAG),
        () => file
      )
    )

    expect(found.sort()).toEqual(['app/global-error.tsx', 'app/layout.tsx'])
  })

  it('跳转链接指向根布局的 main, 并排在顶栏之前', () => {
    const mainTag = layout.match(/<main\b[^>]*>/)?.[0]
    const mainId = mainTag?.match(/\bid="([^"]+)"/)?.[1]

    expect(mainId).toBeTruthy()
    expect(renderToStaticMarkup(createElement(KunSkipLink))).toContain(
      `href="#${mainId}"`
    )
    // 长期挂着 tabindex 时, 点一下正文里的文字再按 Tab 会回到正文开头 (见 utils/kunParkFocus.ts)
    expect(mainTag).not.toContain('tabIndex')

    const skipLinkAt = layout.indexOf('<KunSkipLink />')
    expect(skipLinkAt).toBeGreaterThan(-1)
    expect(skipLinkAt).toBeLessThan(layout.indexOf('<KunTopBar'))
  })
})
