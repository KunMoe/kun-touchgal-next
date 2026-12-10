import * as z from 'zod'
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const {
  verifyHeaderCookieMock,
  viewerSessionOfRequestMock,
  getQueryMock,
  deleteQueryMock,
  postBodyMock,
  putBodyMock,
  formDataMock,
  kunAbuseGateMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  viewerSessionOfRequestMock: vi.fn(),
  getQueryMock: vi.fn(),
  deleteQueryMock: vi.fn(),
  postBodyMock: vi.fn(),
  putBodyMock: vi.fn(),
  formDataMock: vi.fn(),
  kunAbuseGateMock: vi.fn()
}))

// 与路由测试同样的 mock 形状: next/server 只有 NextResponse.json
vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: ResponseInit) =>
      new Response(JSON.stringify(body), {
        ...init,
        headers: { 'content-type': 'application/json' }
      })
  }
}))
vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))
// 这个请求的会话结论; 不设就是没有结论 (只 mock 了 verifyHeaderCookie 的路由测试都是这样)
vi.mock('~/server/viewer/fromRequest', () => ({
  viewerSessionOfRequest: viewerSessionOfRequestMock
}))
vi.mock('~/server/abuse/budget', () => ({ kunAbuseGate: kunAbuseGateMock }))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))
vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParseGetQuery: getQueryMock,
  kunParseDeleteQuery: deleteQueryMock,
  kunParsePostBody: postBodyMock,
  kunParsePutBody: putBodyMock,
  kunParseFormData: formDataMock
}))

import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunLog } from '~/lib/log.server'
import { Prisma } from '~/prisma/generated/prisma/client'

const req = new Request('http://localhost/api/x') as unknown as NextRequest
const schema = z.object({ id: z.coerce.number() })
const user = { uid: 7, role: 1, name: 'kun' }
const superAdmin = { uid: 1, role: 4, name: 'root' }

const body = async (response: Response) => response.json()

beforeEach(() => {
  vi.resetAllMocks()
})

describe('访问级别', () => {
  it('public 不读会话', async () => {
    const handler = vi.fn(async () => ({ ok: true }))
    const GET = kunRoute.get({ auth: 'public', handler })

    await expect(body(await GET(req))).resolves.toEqual({ ok: true })
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ actor: undefined })
    )
  })

  it('optional 游客放行, actor 为 null', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const handler = vi.fn(async () => ({}))
    await kunRoute.get({ auth: 'optional', handler })(req)

    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ actor: null })
    )
  })

  it('optional 已登录时带上 actor', async () => {
    verifyHeaderCookieMock.mockResolvedValue(user)
    const handler = vi.fn(async () => ({}))
    await kunRoute.get({ auth: 'optional', handler })(req)

    expect(verifyHeaderCookieMock).toHaveBeenCalledWith(req)
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ actor: user })
    )
  })

  it('user 游客拦在 handler 之前', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const handler = vi.fn(async () => ({}))
    const response = await kunRoute.get({ auth: 'user', handler })(req)

    expect(response.status).toBe(200)
    await expect(body(response)).resolves.toBe('用户未登录')
    expect(handler).not.toHaveBeenCalled()
  })

  it('user 会话结论是匿名时照旧是 200 的未登录', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    viewerSessionOfRequestMock.mockResolvedValue({ kind: 'anonymous' })
    const response = await kunRoute.get({
      auth: 'user',
      handler: async () => ({})
    })(req)

    expect(viewerSessionOfRequestMock).toHaveBeenCalledWith(req)
    expect(response.status).toBe(200)
    await expect(body(response)).resolves.toBe('用户未登录')
    expect(kunLog).not.toHaveBeenCalled()
  })

  // 没拿到会话服务的答复不是「未登录」: 503 让客户端把它当作请求没有得到应答
  it('user 会话服务不可用时回 503, 不进 handler, 记一条日志', async () => {
    const cause = new Error('redis down')
    verifyHeaderCookieMock.mockResolvedValue(null)
    viewerSessionOfRequestMock.mockResolvedValue({ kind: 'unavailable', cause })
    const handler = vi.fn(async () => ({}))
    const response = await kunRoute.post({ auth: 'user', handler })(req)

    expect(response.status).toBe(503)
    await expect(body(response)).resolves.toBe('会话服务暂时不可用')
    expect(handler).not.toHaveBeenCalled()
    expect(kunLog).toHaveBeenCalledTimes(1)
    expect(kunLog).toHaveBeenCalledWith(
      'auth.session_unavailable',
      { source: 'route' },
      cause
    )
  })

  it('user 会话服务不可用时 legacyDeny 的文案与 401 不生效', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    viewerSessionOfRequestMock.mockResolvedValue({
      kind: 'unavailable',
      cause: new Error('db down')
    })
    const response = await kunRoute.get({
      auth: 'user',
      legacyDeny: { unauthenticated: '请先登录', unauthenticatedStatus: 401 },
      handler: async () => ({})
    })(req)

    expect(response.status).toBe(503)
    await expect(body(response)).resolves.toBe('会话服务暂时不可用')
  })

  it('auth-first 的入口在会话服务不可用时同样回 503, 不解析输入', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    viewerSessionOfRequestMock.mockResolvedValue({
      kind: 'unavailable',
      cause: new Error('redis down')
    })
    const response = await kunRoute.post({
      auth: 'user',
      order: 'auth-first',
      input: schema,
      handler: async () => ({})
    })(req)

    expect(response.status).toBe(503)
    expect(postBodyMock).not.toHaveBeenCalled()
  })

  it('optional 会话服务不可用时照旧按游客放行, 不看会话结论', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    viewerSessionOfRequestMock.mockResolvedValue({
      kind: 'unavailable',
      cause: new Error('redis down')
    })
    const handler = vi.fn(async () => ({ ok: true }))
    const response = await kunRoute.get({ auth: 'optional', handler })(req)

    expect(response.status).toBe(200)
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ actor: null })
    )
    expect(viewerSessionOfRequestMock).not.toHaveBeenCalled()
  })

  it('user 已登录时把 actor 交给 handler', async () => {
    verifyHeaderCookieMock.mockResolvedValue(user)
    const handler = vi.fn(async () => ({}))
    await kunRoute.get({ auth: 'user', handler })(req)

    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ actor: user, req })
    )
    // 已登录的请求不读会话结论
    expect(viewerSessionOfRequestMock).not.toHaveBeenCalled()
  })

  it('能力不足按能力的最低角色给出拒绝文案', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ ...user, role: 3 })
    const handler = vi.fn(async () => ({}))

    await expect(
      body(
        await kunRoute.get({
          auth: 'user',
          capability: 'admin.access',
          handler
        })(req)
      )
    ).resolves.toBe('本页面仅超级管理员可访问')

    verifyHeaderCookieMock.mockResolvedValue(user)
    await expect(
      body(
        await kunRoute.get({ auth: 'user', capability: 'tag.manage', handler })(
          req
        )
      )
    ).resolves.toBe('本页面仅管理员可访问')
    expect(handler).not.toHaveBeenCalled()
  })

  it('能力足够时放行', async () => {
    verifyHeaderCookieMock.mockResolvedValue(superAdmin)
    const handler = vi.fn(async () => ({ ok: 1 }))
    const response = await kunRoute.get({
      auth: 'user',
      capability: 'admin.access',
      handler
    })(req)

    await expect(body(response)).resolves.toEqual({ ok: 1 })
  })

  it('legacyDeny 保留迁移前的未登录文案与 401', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const response = await kunRoute.get({
      auth: 'user',
      legacyDeny: { unauthenticated: '请先登录', unauthenticatedStatus: 401 },
      handler: async () => ({})
    })(req)

    expect(response.status).toBe(401)
    await expect(body(response)).resolves.toBe('请先登录')
  })

  it('legacyDeny 只改文案时状态码仍是 200', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const response = await kunRoute.get({
      auth: 'user',
      legacyDeny: { unauthenticated: '用户登录失效' },
      handler: async () => ({})
    })(req)

    expect(response.status).toBe(200)
    await expect(body(response)).resolves.toBe('用户登录失效')
  })

  it('legacyDeny 保留迁移前的能力拒绝文案', async () => {
    verifyHeaderCookieMock.mockResolvedValue(user)
    const response = await kunRoute.put({
      auth: 'user',
      capability: 'admin.access',
      legacyDeny: { forbidden: '仅超级管理员可访问' },
      handler: async () => ({})
    })(req)

    await expect(body(response)).resolves.toBe('仅超级管理员可访问')
  })
})

describe('解析与鉴权的顺序', () => {
  it('默认先解析: 校验失败时不碰会话', async () => {
    getQueryMock.mockReturnValue('id 无效')
    const handler = vi.fn(async () => ({}))
    const response = await kunRoute.get({
      auth: 'user',
      input: schema,
      handler
    })(req)

    await expect(body(response)).resolves.toBe('id 无效')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(handler).not.toHaveBeenCalled()
  })

  it('默认先解析: 通过后再鉴权, 输入交给 handler', async () => {
    postBodyMock.mockResolvedValue({ id: 3 })
    verifyHeaderCookieMock.mockResolvedValue(user)
    const handler = vi.fn(async () => ({}))
    await kunRoute.post({ auth: 'user', input: schema, handler })(req)

    expect(postBodyMock).toHaveBeenCalledWith(req, schema, {
      maxBytes: undefined
    })
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ input: { id: 3 }, actor: user })
    )
  })

  it('auth-first: 游客拦在解析之前', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const response = await kunRoute.post({
      auth: 'user',
      order: 'auth-first',
      input: schema,
      handler: async () => ({})
    })(req)

    await expect(body(response)).resolves.toBe('用户未登录')
    expect(postBodyMock).not.toHaveBeenCalled()
  })

  it('auth-first: 鉴权通过后解析失败返回校验消息', async () => {
    verifyHeaderCookieMock.mockResolvedValue(user)
    postBodyMock.mockResolvedValue('token 无效')
    const handler = vi.fn(async () => ({}))
    const response = await kunRoute.post({
      auth: 'user',
      order: 'auth-first',
      input: schema,
      handler
    })(req)

    await expect(body(response)).resolves.toBe('token 无效')
    expect(verifyHeaderCookieMock).toHaveBeenCalledTimes(1)
    expect(handler).not.toHaveBeenCalled()
  })

  it('不写 input 时不解析', async () => {
    verifyHeaderCookieMock.mockResolvedValue(user)
    await kunRoute.post({ auth: 'user', handler: async () => ({}) })(req)

    expect(postBodyMock).not.toHaveBeenCalled()
  })

  it('按方法选择解析函数, form 改用表单解析', async () => {
    getQueryMock.mockReturnValue({ id: 1 })
    deleteQueryMock.mockReturnValue({ id: 2 })
    postBodyMock.mockResolvedValue({ id: 3 })
    putBodyMock.mockResolvedValue({ id: 4 })
    formDataMock.mockResolvedValue({ id: 5 })
    const handler = vi.fn(async ({ input }: { input: unknown }) => ({ input }))
    const def = { auth: 'public' as const, input: schema, handler }

    const results = await Promise.all(
      [
        kunRoute.get(def),
        kunRoute.delete(def),
        kunRoute.post(def),
        kunRoute.put(def),
        kunRoute.post({ ...def, form: true, maxBytes: 300 }),
        kunRoute.put({ ...def, form: true, maxBytes: 300 })
      ].map(async (route) => body(await route(req)))
    )

    expect(results.map((result) => result.input.id)).toEqual([1, 2, 3, 4, 5, 5])
  })

  it('请求体的字节预算原样交给解析函数', async () => {
    postBodyMock.mockResolvedValue({ id: 3 })
    putBodyMock.mockResolvedValue({ id: 4 })
    formDataMock.mockResolvedValue({ id: 5 })
    const handler = vi.fn(async () => ({}))
    const def = { auth: 'public' as const, input: schema, handler }

    await kunRoute.post({ ...def, maxBytes: 100 })(req)
    await kunRoute.put({ ...def, maxBytes: 200 })(req)
    await kunRoute.post({ ...def, form: true, maxBytes: 300 })(req)

    expect(postBodyMock).toHaveBeenCalledWith(req, schema, { maxBytes: 100 })
    expect(putBodyMock).toHaveBeenCalledWith(req, schema, { maxBytes: 200 })
    expect(formDataMock).toHaveBeenCalledWith(req, schema, { maxBytes: 300 })
  })

  it('multipart 不写预算、不读请求体的入口写了预算, 都编译不过 (由 tsc 检查)', () => {
    const def = { auth: 'public' as const, input: schema, handler: vi.fn() }
    const bare = { auth: 'public' as const, handler: vi.fn() }

    // @ts-expect-error multipart 没有默认预算
    expect(() => kunRoute.post({ ...def, form: true })).not.toThrow()
    // @ts-expect-error GET 不读请求体
    expect(() => kunRoute.get({ ...def, maxBytes: 100 })).not.toThrow()
    // @ts-expect-error DELETE 不读请求体
    expect(() => kunRoute.delete({ ...def, maxBytes: 100 })).not.toThrow()
    // @ts-expect-error 不写 input 时 kunRoute 不读请求体, 预算写了也不生效
    expect(() => kunRoute.post({ ...bare, maxBytes: 100 })).not.toThrow()
    expect(() =>
      // @ts-expect-error 同上, multipart 也一样
      kunRoute.put({ ...bare, form: true, maxBytes: 100 })
    ).not.toThrow()
  })
})

describe('动态段', () => {
  it('最先解析, 交给 handler', async () => {
    getQueryMock.mockReturnValue({ id: 1 })
    verifyHeaderCookieMock.mockResolvedValue(user)
    const handler = vi.fn(async () => ({}))
    await kunRoute.get({
      auth: 'user',
      params: ({ id }) => Number(id),
      input: schema,
      handler
    })(req, { params: Promise.resolve({ id: '42' }) })

    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ params: 42 })
    )
  })

  it('校验失败时返回消息, 不解析也不鉴权', async () => {
    const response = await kunRoute.get({
      auth: 'user',
      params: () => '无效的会话 ID',
      input: schema,
      handler: async () => ({})
    })(req, { params: Promise.resolve({ id: 'x' }) })

    await expect(body(response)).resolves.toBe('无效的会话 ID')
    expect(getQueryMock).not.toHaveBeenCalled()
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
  })

  it('路由的第二个参数缺省时按空对象解析', async () => {
    const parser = vi.fn(() => 1)
    await kunRoute.get({
      auth: 'public',
      params: parser,
      handler: async () => ({})
    })(req)

    expect(parser).toHaveBeenCalledWith({})
  })
})

describe('频率预算', () => {
  it('声明 abuse 时在解析与鉴权之后按会话的操作者扣, 再进 handler', async () => {
    postBodyMock.mockReturnValue({ id: 1 })
    verifyHeaderCookieMock.mockResolvedValue(user)
    kunAbuseGateMock.mockResolvedValue(null)
    const handler = vi.fn(async () => ({ ok: true }))
    const POST = kunRoute.post({
      auth: 'user',
      input: schema,
      abuse: ['content.comment', 'report.create'],
      handler
    })

    await expect(body(await POST(req))).resolves.toEqual({ ok: true })
    expect(kunAbuseGateMock).toHaveBeenCalledExactlyOnceWith(
      ['content.comment', 'report.create'],
      user
    )
    expect(verifyHeaderCookieMock.mock.invocationCallOrder[0]).toBeLessThan(
      kunAbuseGateMock.mock.invocationCallOrder[0]
    )
    expect(kunAbuseGateMock.mock.invocationCallOrder[0]).toBeLessThan(
      handler.mock.invocationCallOrder[0]
    )
  })

  it('超限时以 200 回预算的文案, 不进 handler', async () => {
    verifyHeaderCookieMock.mockResolvedValue(user)
    kunAbuseGateMock.mockResolvedValue('操作过于频繁, 请 3 分钟后再试')
    const handler = vi.fn(async () => ({}))
    const response = await kunRoute.post({
      auth: 'user',
      abuse: ['content.comment'],
      handler
    })(req)

    expect(response.status).toBe(200)
    await expect(body(response)).resolves.toBe('操作过于频繁, 请 3 分钟后再试')
    expect(handler).not.toHaveBeenCalled()
  })

  it('校验失败、没登录的请求不计数', async () => {
    const POST = kunRoute.post({
      auth: 'user',
      input: schema,
      abuse: ['content.comment'],
      handler: async () => ({})
    })

    postBodyMock.mockReturnValue('评论内容不能为空')
    await POST(req)
    postBodyMock.mockReturnValue({ id: 1 })
    verifyHeaderCookieMock.mockResolvedValue(null)
    await POST(req)

    expect(kunAbuseGateMock).not.toHaveBeenCalled()
  })

  it('不声明 abuse 时不计数', async () => {
    verifyHeaderCookieMock.mockResolvedValue(user)
    await kunRoute.post({ auth: 'user', handler: async () => ({}) })(req)

    expect(kunAbuseGateMock).not.toHaveBeenCalled()
  })
})

describe('返回值', () => {
  it('字符串以 200 返回', async () => {
    const response = await kunRoute.get({
      auth: 'public',
      handler: async () => '未找到 Galgame'
    })(req)

    expect(response.status).toBe(200)
    await expect(body(response)).resolves.toBe('未找到 Galgame')
  })

  it('Response 原样透传', async () => {
    const original = new Response('gone', { status: 410 })
    const response = await kunRoute.post({
      auth: 'public',
      handler: () => original
    })(req)

    expect(response).toBe(original)
  })

  // 出参与入参留在返回类型上 (T73): types/api/contract.ts 从这里推出 kunFetch 的出入参。
  // 返回类型写成 Promise<Response> 会把出参抹成不可知
  it('返回类型带着回调的成功体与 schema 的输入类型 (由 tsc 检查)', () => {
    const plain = kunRoute.post({
      auth: 'public',
      input: schema,
      handler: async ({ input }) =>
        input.id > 1 ? { added: true, at: new Date() } : '没有这一项'
    })
    expectTypeOf(plain).returns.resolves.toEqualTypeOf<
      NextResponse<{ added: boolean; at: Date } | string>
    >()
    expectTypeOf(plain.__kunInput).toEqualTypeOf<{ id: unknown } | undefined>()

    const json = kunRoute.get({
      auth: 'public',
      handler: () => NextResponse.json({ ok: true }, { status: 201 })
    })
    expectTypeOf(json).returns.resolves.toEqualTypeOf<
      NextResponse<{ ok: boolean } | string>
    >()
    expectTypeOf(json.__kunInput).toEqualTypeOf<unknown>()

    const raw = kunRoute.get({
      auth: 'public',
      handler: () => new Response('gone', { status: 410 })
    })
    expectTypeOf(raw).returns.resolves.toEqualTypeOf<NextResponse<unknown>>()
  })
})

describe('违例兜底', () => {
  const violation = (code: string) =>
    new Prisma.PrismaClientKnownRequestError(`violation ${code}`, {
      code,
      clientVersion: 'test'
    })
  const throwing = (error: unknown) =>
    kunRoute.post({
      auth: 'user',
      handler: async () => {
        throw error
      }
    })

  beforeEach(() => {
    verifyHeaderCookieMock.mockResolvedValue(user)
  })

  it.each([
    ['P2003', '相关内容不存在或已被删除, 请刷新页面后重试'],
    ['P2025', '相关内容不存在或已被删除, 请刷新页面后重试'],
    ['P2002', '数据已存在或已被修改, 请刷新页面后重试']
  ])('%s 回 200 + 通用文案并记 warn', async (code, message) => {
    const response = await throwing(violation(code))(req)

    expect(response.status).toBe(200)
    await expect(body(response)).resolves.toBe(message)
    expect(kunLog).toHaveBeenCalledTimes(1)
    expect(kunLog).toHaveBeenCalledWith('route.violation', {
      method: 'POST',
      path: '/api/x',
      uid: user.uid,
      code
    })
  })

  // 重抛的异常由 instrumentation.ts 的 onRequestError 记为 request.unhandled, 这里再记就多一份堆栈
  it('其余 Prisma 已知错误 (P2034 等) 这里不记, 原样重抛', async () => {
    const error = violation('P2034')

    await expect(throwing(error)(req)).rejects.toBe(error)
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('不是 Prisma 已知错误的异常原样重抛, 只看类型不看 code 字段', async () => {
    const error = Object.assign(new Error('fk'), { code: 'P2003' })

    await expect(throwing(error)(req)).rejects.toBe(error)
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('解析与鉴权抛出的异常不归兜底管', async () => {
    const error = violation('P2003')
    verifyHeaderCookieMock.mockRejectedValue(error)

    await expect(throwing(new Error('unreachable'))(req)).rejects.toBe(error)
    expect(kunLog).not.toHaveBeenCalled()
  })
})

describe('测试兼容', () => {
  it('parseQuery 的 mock 只给本路由用的那一个解析函数时也能加载与运行', async () => {
    vi.resetModules()
    vi.doMock('~/app/api/utils/parseQuery', () => ({
      kunParsePutBody: async () => ({ id: 9 })
    }))
    const { kunRoute: isolated } = await import('~/app/api/utils/kunRoute')
    const PUT = isolated.put({
      auth: 'public',
      input: schema,
      handler: async ({ input }) => input
    })

    await expect(body(await PUT(req))).resolves.toEqual({ id: 9 })
    vi.doUnmock('~/app/api/utils/parseQuery')
  })
})

describe('类型', () => {
  it('编译期约束 (由 pnpm typecheck 执行)', () => {
    // @ts-expect-error auth 必填
    kunRoute.get({ handler: async () => ({}) })

    kunRoute.get({
      auth: 'optional',
      handler: async ({ actor }) => {
        // @ts-expect-error optional 的 actor 可能是 null
        return { uid: actor.uid }
      }
    })

    kunRoute.get({
      auth: 'user',
      input: schema,
      handler: async ({ actor, input }) => ({ n: actor.uid + input.id })
    })

    kunRoute.get({
      auth: 'optional',
      // @ts-expect-error capability 只能跟 user
      capability: 'admin.access',
      handler: async () => ({})
    })

    kunRoute.get({
      auth: 'public',
      // @ts-expect-error public 没有拒绝文案可留
      legacyDeny: { unauthenticated: 'x' },
      handler: async () => ({})
    })

    kunRoute.post({
      auth: 'optional',
      // @ts-expect-error abuse 只能跟 user (游客只扣全站窗口, 在属主处调)
      abuse: ['upstream.moyu'],
      handler: async () => ({})
    })

    kunRoute.post({
      auth: 'user',
      // @ts-expect-error 不在策略表里的名字
      abuse: ['content.like'],
      handler: async () => ({})
    })

    kunRoute.post({
      auth: 'optional',
      // @ts-expect-error audit 只能跟 user (游客入口没有可以记名的操作者)
      audit: ['user.update'],
      handler: async () => ({})
    })

    kunRoute.post({
      auth: 'user',
      // @ts-expect-error 没登记的审计动作
      audit: ['user.purge'],
      handler: async () => ({})
    })

    kunRoute.post({
      auth: 'user',
      audit: { exempt: '这一行自带操作者' },
      handler: async () => ({})
    })

    kunRoute.post({
      auth: 'user',
      // @ts-expect-error 顶层可空的请求体 schema 会放过解析失败的 null
      input: schema.nullable(),
      handler: async () => ({})
    })

    kunRoute.head({
      auth: 'public',
      // @ts-expect-error PATCH / HEAD / OPTIONS 不解析输入
      input: schema,
      handler: async () => ({})
    })

    expect(true).toBe(true)
  })
})
