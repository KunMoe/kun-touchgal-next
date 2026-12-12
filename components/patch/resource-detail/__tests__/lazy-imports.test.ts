import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// 资源详情页首屏曾是最重的公开路由 (549KB gz): 仅上传者 / 管理员可用的编辑
// 表单带入 zod 全量 / RHF / Select / 上传, 游客看不到的评论区也整块下发.
// 两者改为按需加载后首屏 34 块 → 25 块, −196KB gz (−35.8%).
// 任何一处退回静态导入, Turbopack 都会把整组块重新挂回页面入口
const readSource = (file: string) =>
  readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf-8')

const source = readSource('../ResourceDetail.tsx')

const COMMENTS = '~/components/patch/comment/Comments'

const dynamicBlocks = [
  ...source.matchAll(/^const \w+ = dynamic\(([\s\S]*?)^\)$/gm)
].map((match) => match[1])

describe('ResourceDetail 按需加载编辑弹窗与评论区', () => {
  it.each(['EditResourceDialog', 'Comments'])('不静态导入 %s', (name) => {
    expect(source).not.toMatch(new RegExp(`from '[^']*/${name}'`))
  })

  // 编辑弹窗点了才挂载: 与资源 tab 共用 kunLazy 的持有者 (预热命中时同步渲染, 不经 Suspense)
  it('编辑弹窗经 kunLazy 的持有者加载', () => {
    expect(source).toContain(
      "from '~/components/patch/resource/edit/LazyEditResourceDialog'"
    )
    expect(
      readSource('../../resource/edit/LazyEditResourceDialog.tsx')
    ).toMatch(
      /^export const LazyEditResourceDialog = kunLazy\(\s*\(\) =>\s*import\('\.\/EditResourceDialog'\)/m
    )
  })

  // 评论区随页面渲染 (登录用户 SSR 时预加载它的块), 仍用 next/dynamic
  it('评论区经 next/dynamic 加载', () => {
    expect(
      dynamicBlocks.some((block) => block.includes(`import('${COMMENTS}')`))
    ).toBe(true)
  })

  // ssr:true 且无 loading 时 next/dynamic 不包 Suspense, 评论块未到会挂起外层
  // 边界, 拖住整个详情页的水合
  it('评论区的 dynamic 带 loading', () => {
    const block = dynamicBlocks.find((block) =>
      block.includes(`import('${COMMENTS}')`)
    )
    expect(block).toMatch(/\bloading:/)
  })
})
