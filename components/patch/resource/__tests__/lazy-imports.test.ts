import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// /[id] 资源 tab 的懒加载组曾有 129.7KB gz, 其中约 118KB 是只有发布者 / 作者 /
// 管理员才用得到的表单 (zod / RHF / Select / 上传) 与只服务「补丁」分区的 DOMPurify,
// 每位访客都要等它们下完资源列表才出现. 拆出后该组 8 块 → 2 块, 11.2KB gz.
// 任何一处退回静态导入, Turbopack 都会把整组块重新并回资源 tab.
// DOMPurify 与浏览器端的 markdown 管线后来随鲲补丁备注改为服务端渲染一并删除 (T59)
const readSource = (file: string) =>
  readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf-8')

const resourceSource = readSource('../Resource.tsx')

const kunLazyBlocks = (source: string) =>
  [
    ...source.matchAll(/^(?:export )?const \w+ = kunLazy\(([\s\S]*?)^\)$/gm)
  ].map((match) => match[1])

// 各列: 被加载的模块, 持有者所在的文件, 持有者里的 import() 说明符
const lazyForms = [
  ['PublishResource', '../Resource.tsx', './publish/PublishResource'],
  [
    'EditResourceDialog',
    '../edit/LazyEditResourceDialog.tsx',
    './EditResourceDialog'
  ]
]

describe('资源 tab 按需加载发布 / 编辑表单', () => {
  it.each(lazyForms)('Resource.tsx 不静态导入 %s', (name) => {
    expect(resourceSource).not.toMatch(new RegExp(`from '[^']*/${name}'`))
  })

  it.each(lazyForms)(
    '%s 经 kunLazy 的持有者加载',
    (_name, holderFile, specifier) => {
      expect(
        kunLazyBlocks(readSource(holderFile)).some((block) =>
          block.includes(`import('${specifier}')`)
        )
      ).toBe(true)
    }
  )

  it('编辑表单的持有者由 Resource.tsx 渲染、Tabs.tsx 预热', () => {
    expect(resourceSource).toContain("from './edit/LazyEditResourceDialog'")
    expect(readSource('../Tabs.tsx')).toContain(
      'void LazyEditResourceDialog.preload()'
    )
  })
})
