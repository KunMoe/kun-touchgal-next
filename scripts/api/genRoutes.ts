import { writeFileSync } from 'node:fs'
import {
  KUN_API_ROUTES_FILE,
  listKunApiRouteFiles,
  renderKunApiRoutes
} from './lib/routes'

// pnpm gen:api-routes: 重写 types/api/routes.gen.ts。不挂在 pretypecheck 上: 那样 CI 会先替你
// 重新生成, 漏提交的陈旧文件反而查不出来; 陈旧由 types/api/__tests__/routes-gen.test.ts 报
const cwd = process.cwd()
writeFileSync(
  `${cwd}/${KUN_API_ROUTES_FILE}`,
  renderKunApiRoutes(listKunApiRouteFiles(cwd))
)
