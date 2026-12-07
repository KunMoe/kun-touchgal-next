import { existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// 沿源码里的模块说明符走图的守护测试共用的解析 (客户端边界、vi.mock 目标)。
export const repoRoot = fileURLToPath(new URL('../', import.meta.url))

// 只补全 .ts / .tsx / index。刻意不解析 .d.ts: 声明文件不产生运行时代码,
// `import { KunTreeNode } from '~/lib/mdx/types'` 这类值导入语法引类型的写法
// 解析为 null 跳过才是对的。裸包名 (node_modules) 同样跳过。
export const resolveSpecifier = (specifier: string, fromFile: string) => {
  let base: string
  if (specifier.startsWith('~/')) {
    base = join(repoRoot, specifier.slice(2))
  } else if (specifier.startsWith('.')) {
    base = resolve(dirname(fromFile), specifier)
  } else {
    return null
  }
  // 说明符带 .js / .jsx / .mjs 后缀时, TypeScript 与 vitest 都解析到同名的 .ts / .tsx
  base = base.replace(/\.[cm]?jsx?$/, '')

  const candidates = [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx')
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}
