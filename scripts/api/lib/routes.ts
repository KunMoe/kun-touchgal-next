import { globSync } from 'node:fs'

// types/api/routes.gen.ts 的生成逻辑 (T73)。路由表的键是 kunFetch 的首参 (不带 /api 前缀), 值是
// 那个 route.ts 的模块类型, types/api/contract.ts 从里面的 handler 类型推出出入参。
// 只写整句 import type: 不产生运行时依赖, 客户端 bundle 守护 (__tests__/client-bundle-boundary.test.ts)
// 也跳过整句 type 导入; 写成 typeof import('…') 会被它当成值边, 所以不用

export const KUN_API_ROUTES_FILE = 'types/api/routes.gen.ts'

export const listKunApiRouteFiles = (cwd: string) =>
  globSync('app/api/**/route.ts', { cwd }).sort()

const pathOf = (file: string) =>
  file.replace(/^app\/api/, '').replace(/\/route\.ts$/, '') || '/'

const aliasOf = (path: string) => `r${path.replace(/[^A-Za-z0-9]+/g, '_')}`

export const renderKunApiRoutes = (files: readonly string[]) => {
  const routes = [...files].sort().map((file) => {
    const path = pathOf(file)
    return {
      path,
      alias: aliasOf(path),
      specifier: `~/${file.replace(/\.ts$/, '')}`
    }
  })

  const seen = new Map<string, string>()
  for (const route of routes) {
    const other = seen.get(route.alias)
    if (other) {
      throw new Error(
        `路由 ${other} 与 ${route.path} 的别名都是 ${route.alias}, 改一下 aliasOf`
      )
    }
    seen.set(route.alias, route.path)
  }

  return [
    '// 由 pnpm gen:api-routes 生成 (scripts/api/lib/routes.ts), 不要手改。',
    '// 增删 app/api 下的 route.ts 之后重新生成并提交; types/api/__tests__/routes-gen.test.ts 核对它是最新的',
    '',
    ...routes.map(
      (route) => `import type * as ${route.alias} from '${route.specifier}'`
    ),
    '',
    'export interface KunApiRouteModules {',
    ...routes.map((route) => `  '${route.path}': typeof ${route.alias}`),
    '}',
    ''
  ].join('\n')
}
