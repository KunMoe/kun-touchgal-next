import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onRequestError, register } from '~/instrumentation'

let lines: string[]

beforeEach(() => {
  lines = []
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
    lines.push(String(chunk))
    return true
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.doUnmock('~/config/env.server')
  vi.doUnmock('sharp')
})

// register() 里的依赖都是动态 import: doMock 之后再调用就拿到替身
describe('register', () => {
  const calls: string[] = []
  const mockStartup = (assertServerEnv: () => unknown) => {
    calls.length = 0
    vi.doMock('~/config/env.server', () => ({
      assertServerEnv: () => {
        calls.push('assertServerEnv')
        return assertServerEnv()
      }
    }))
    vi.doMock('sharp', () => ({
      default: { concurrency: () => calls.push('sharp.concurrency') }
    }))
    vi.spyOn(process, 'on').mockImplementation((event) => {
      calls.push(`process.on:${String(event)}`)
      return process
    })
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
      lines.push(String(chunk))
      return true
    })
  }

  it('第一句先校验环境, 通过之后才碰 sharp 与进程监听, 并记一条 config.ready', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    vi.stubEnv('KUN_ENABLE_CRON', 'false')
    mockStartup(() => ({ oidc: 'on', bangumi: 'anonymous' }))

    await register()

    expect(calls).toEqual([
      'assertServerEnv',
      'sharp.concurrency',
      'process.on:unhandledRejection',
      'process.on:uncaughtExceptionMonitor'
    ])
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0])).toMatchObject({
      level: 'info',
      event: 'config.ready',
      fields: { oidc: 'on', bangumi: 'anonymous' }
    })
  })

  // Next 把 register() 的抛错原样重抛, 起服务的那一层随即 process.exit(1)
  it('环境不合 schema 时原样抛出, 后面的初始化一步都不做', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    const failure = new Error('环境变量校验未通过: [auth] JWT_SECRET')
    mockStartup(() => {
      throw failure
    })

    await expect(register()).rejects.toBe(failure)
    expect(calls).toEqual(['assertServerEnv'])
    expect(lines).toHaveLength(0)
  })

  it('不在 Node runtime 时不校验', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge')
    mockStartup(() => {
      throw new Error('不该被调用')
    })

    await register()
    expect(calls).toEqual([])
  })
})

const renderContext = {
  routerKind: 'App Router',
  routePath: '/user/setting/email/revert',
  routeType: 'render',
  renderSource: 'react-server-components',
  revalidateReason: undefined,
  renderType: 'dynamic'
} as const

describe('onRequestError', () => {
  it('记一条 request.unhandled: 带路由上下文、digest、x-request-id 与堆栈; query 与其余请求头都不进日志', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    const error = Object.assign(new Error('render exploded'), {
      digest: '2381930472'
    })
    await onRequestError(
      error,
      {
        path: '/api/user/setting/email/revert?token=REVERT-SECRET',
        method: 'GET',
        headers: {
          cookie: 'kun-galgame-patch-moe-token=SESSION-SECRET',
          authorization: 'Bearer AUTH-SECRET',
          'x-request-id': 'req-42'
        }
      },
      renderContext
    )

    expect(lines).toHaveLength(1)
    const output = lines[0]
    expect(output).not.toContain('REVERT-SECRET')
    expect(output).not.toContain('SESSION-SECRET')
    expect(output).not.toContain('AUTH-SECRET')
    const record = JSON.parse(output)
    expect(record).toMatchObject({
      level: 'error',
      event: 'request.unhandled',
      fields: {
        path: '/api/user/setting/email/revert',
        method: 'GET',
        routePath: '/user/setting/email/revert',
        routeType: 'render',
        renderSource: 'react-server-components',
        digest: '2381930472',
        requestId: 'req-42'
      },
      err: { name: 'Error', message: 'render exploded', digest: '2381930472' }
    })
    expect(record.err.stack.length).toBeGreaterThan(0)
  })

  it('Route Handler 的错误没有 digest, 照样带堆栈记下', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    await onRequestError(
      new TypeError('x is undefined'),
      {
        path: '/api/patch',
        method: 'POST',
        headers: { 'x-request-id': ['first', 'second'] }
      },
      {
        routerKind: 'App Router',
        routePath: '/api/patch/route',
        routeType: 'route',
        revalidateReason: undefined
      } as never
    )
    const record = JSON.parse(lines[0])
    expect(record.fields).toEqual({
      path: '/api/patch',
      method: 'POST',
      routePath: '/api/patch/route',
      routeType: 'route',
      requestId: 'first'
    })
    expect(record.err.name).toBe('TypeError')
    expect(record.err.stack.length).toBeGreaterThan(0)
  })

  it('不在 Node runtime 时什么也不做', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge')
    await onRequestError(
      new Error('edge'),
      { path: '/', method: 'GET', headers: {} },
      renderContext
    )
    expect(lines).toHaveLength(0)
  })
})
