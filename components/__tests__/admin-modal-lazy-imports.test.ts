import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// 标签 / 会社的创建与编辑弹窗只有管理员用得到, 却连带 zod 全量 / RHF / Select.
// 静态导入时 Turbopack 把整组块挂进页面入口, 每位访客首屏多下 14-131KB gz
// (/company -27%, /tag/[id] 与 /company/[id] -22%). 任何一处退回静态导入都会复发.
// 两个删除弹窗没有表单, 各约 2.7KB gz
// /[id] 的标签 / 会社关联编辑器同理 (Input / Checkbox / ScrollShadow, -18.9KB gz)
const readSource = (file: string) =>
  readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf-8')

const blocksOf = (callee: string, source: string) =>
  [
    ...source.matchAll(
      new RegExp(
        `^(?:export )?const \\w+ = ${callee}\\(([\\s\\S]*?)^\\)$`,
        'gm'
      )
    )
  ].map((match) => match[1])

// 弹窗是点了按钮才挂载的: 经 kunLazy 的持有者加载 (预热命中时同步渲染, 不经 Suspense)。
// 各列: 站点, 被加载的模块, 持有者所在的文件, 持有者里的 import() 说明符, 站点导入持有者的说明符
// (持有者就写在站点里时为 null)
const modalCases = [
  [
    '../tag/TagHeader.tsx',
    'CreateTagModal',
    '../tag/TagHeader.tsx',
    '~/components/tag/CreateTagModal',
    null
  ],
  [
    '../tag/detail/Container.tsx',
    'EditTagModal',
    '../tag/detail/Container.tsx',
    './EditTagModal',
    null
  ],
  [
    '../tag/detail/Container.tsx',
    'DeleteTagModal',
    '../tag/detail/Container.tsx',
    './DeleteTagModal',
    null
  ],
  [
    '../company/CompanyHeader.tsx',
    'CompanyFormModal',
    '../company/form/LazyCompanyFormModal.tsx',
    './CompanyFormModal',
    './form/LazyCompanyFormModal'
  ],
  [
    '../company/detail/Container.tsx',
    'CompanyFormModal',
    '../company/form/LazyCompanyFormModal.tsx',
    './CompanyFormModal',
    '../form/LazyCompanyFormModal'
  ],
  [
    '../company/detail/Container.tsx',
    'DeleteCompanyModal',
    '../company/detail/Container.tsx',
    './DeleteCompanyModal',
    null
  ]
] as const

// 关联编辑器随角色翻转挂载 (不是点了才挂), 仍用 next/dynamic
const editorCases = [
  ['../patch/introduction/Tag.tsx', './term/PatchTermEditor'],
  ['../patch/introduction/Company.tsx', './term/PatchTermEditor']
]

describe('管理员弹窗按需加载', () => {
  it.each([
    ...modalCases.map(([file, name]) => [file, name]),
    ...editorCases.map(([file, module]) => [file, module.split('/').pop()])
  ])('%s 不静态导入 %s', (file, name) => {
    expect(readSource(file!)).not.toMatch(new RegExp(`from '[^']*/${name}'`))
  })

  it.each(modalCases)(
    '%s 经 kunLazy 的持有者加载 %s',
    (file, _name, holderFile, specifier, holderImport) => {
      expect(
        blocksOf('kunLazy', readSource(holderFile)).some((block) =>
          block.includes(`import('${specifier}')`)
        )
      ).toBe(true)
      if (holderImport) {
        expect(readSource(file)).toContain(`from '${holderImport}'`)
      }
    }
  )

  // 没有 ssr: false (也没 loading) 时 next/dynamic 不包 Suspense,
  // 角色翻转挂载时会挂起到上层边界, 把整块内容换成兜底
  it.each(editorCases)('%s 加载 %s 时带 ssr: false', (file, module) => {
    expect(
      blocksOf('dynamic', readSource(file)).some(
        (block) =>
          block.includes(`import('${module}')`) && block.includes('ssr: false')
      )
    ).toBe(true)
  })
})
