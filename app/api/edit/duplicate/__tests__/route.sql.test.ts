import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import {
  dataStatements,
  expectEscapedIlike
} from '~/prisma/__tests__/support/sqlShape'

// 查重接口按标题同时匹配 patch.name 与 patch_alias.name: Prisma 把 equals + insensitive
// 编译成不带 ESCAPE 子句的 ILIKE, 两个条件绑定的参数都必须是转义后的字面量

const recorder = await vi.hoisted(async () =>
  (await import('~/prisma/__tests__/support/sqlRecorder')).createSqlRecorder()
)

vi.mock('~/prisma/index', () => recorder.module)

import { GET } from '../route'

const request = (query: string) =>
  new NextRequest(`http://localhost/api/edit/duplicate?${query}`)

beforeEach(() => {
  recorder.reset()
})

describe('GET /api/edit/duplicate 发出的 SQL', () => {
  it('标题查重在 patch.name 与 patch_alias.name 上都发出不带 ESCAPE 的 ILIKE 且绑定转义后的参数', async () => {
    const res = await GET(
      request(`title=${encodeURIComponent('_summer%100\\')}`)
    )

    expect(await res.json()).toEqual({})
    const statements = dataStatements(recorder.take())
    expect(statements).toHaveLength(1)
    expect(statements[0].sql.match(/"name" ILIKE \$\d+/g)).toHaveLength(2)
    expect(statements[0].sql).toContain('"patch_alias"')
    expectEscapedIlike(statements, {
      column: 'name',
      bound: '\\_summer\\%100\\\\'
    })
  })

  it('仅含单个反斜杠的标题也按转义后的双反斜杠绑定, 避免 PG 22025 报错', async () => {
    const res = await GET(request(`title=${encodeURIComponent('\\')}`))

    expect(await res.json()).toEqual({})
    const statements = dataStatements(recorder.take())
    expect(statements).toHaveLength(1)
    expectEscapedIlike(statements, {
      column: 'name',
      bound: '\\\\'
    })
  })
})
