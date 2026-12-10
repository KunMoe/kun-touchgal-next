import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  KUN_API_ROUTES_FILE,
  listKunApiRouteFiles,
  renderKunApiRoutes
} from '~/scripts/api/lib/routes'

const root = fileURLToPath(new URL('../../../', import.meta.url))

describe('types/api/routes.gen.ts', () => {
  it('与 app/api 下的 route.ts 一致 (不一致就跑 pnpm gen:api-routes 并提交)', () => {
    expect(readFileSync(`${root}/${KUN_API_ROUTES_FILE}`, 'utf-8')).toBe(
      renderKunApiRoutes(listKunApiRouteFiles(root))
    )
  })

  // typeof import('…') 会被客户端 bundle 守护当成值边; 整句 import type 被它跳过
  it('只写整句 import type, 不写 import()', () => {
    const output = renderKunApiRoutes([
      'app/api/admin/comment/route.ts',
      'app/api/message/conversation/[id]/route.ts'
    ])
    expect(output).not.toContain('import(')
    expect(
      output.split('\n').filter((line) => line.startsWith('import'))
    ).toEqual([
      "import type * as r_admin_comment from '~/app/api/admin/comment/route'",
      "import type * as r_message_conversation_id_ from '~/app/api/message/conversation/[id]/route'"
    ])
    expect(output).toContain(
      "  '/message/conversation/[id]': typeof r_message_conversation_id_"
    )
  })

  it('两个路由的别名撞了就报错, 不静默覆盖', () => {
    expect(() =>
      renderKunApiRoutes(['app/api/a-b/route.ts', 'app/api/a_b/route.ts'])
    ).toThrow('别名都是 r_a_b')
  })
})
