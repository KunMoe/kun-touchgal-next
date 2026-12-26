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
  vi.doUnmock('~/server/cron')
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

  it('最先校验环境, 通过之后才碰 sharp 与进程监听, 并记一条 config.ready', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    vi.stubEnv('KUN_ENABLE_CRON', 'false')
    mockStartup(() => ({ oidc: 'on', bangumi: 'anonymous', dbPoolMax: 20 }))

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
      fields: { oidc: 'on', bangumi: 'anonymous', dbPoolMax: 20 }
    })
  })

  // Next 的生产服务器不因 register() 抛错而退出 (进程会留着、每个请求回 500), 所以这里自己退:
  // 记一条日志, 等它写出去, 以退出码 1 结束; 之前不放行 register(), 后面的初始化一步都不做
  describe('启动失败', () => {
    const envFailure = Object.assign(
      new Error('环境变量校验未通过: [auth] JWT_SECRET: 缺失'),
      { name: 'KunEnvError' }
    )
    const validEnv = () => ({ oidc: 'on', bangumi: 'token', dbPoolMax: 10 })
    let exit: ReturnType<typeof vi.fn>
    let settled: boolean

    // 在 mockStartup 之后调。假时钟: 兜底的那个定时器不能留到用例之后去调真的 process.exit
    const startFailing = (flushCallbackArrives: boolean) => {
      vi.useFakeTimers()
      vi.stubEnv('NEXT_RUNTIME', 'nodejs')
      exit = vi.fn()
      vi.spyOn(process, 'exit').mockImplementation(exit as never)
      vi.spyOn(process.stderr, 'write').mockImplementation(((
        chunk: unknown,
        _encoding?: unknown,
        callback?: unknown
      ) => {
        if (chunk) {
          lines.push(String(chunk))
        }
        if (flushCallbackArrives && typeof callback === 'function') {
          callback()
        }
        return true
      }) as never)
      settled = false
      void register().finally(() => {
        settled = true
      })
    }

    afterEach(() => {
      vi.useRealTimers()
    })

    it('环境不合 schema: 记一条 config.invalid, 写出去之后以退出码 1 退出, register() 不放行', async () => {
      mockStartup(() => {
        throw envFailure
      })
      startFailing(true)
      // 不拨表 (开着假时钟时 waitFor 自己会拨, 兜底的定时器也能让它通过): 写出的回调一到就该退出了
      await vi.dynamicImportSettled()
      expect(exit).toHaveBeenCalledTimes(1)
      expect(exit).toHaveBeenCalledWith(1)

      expect(calls).toEqual(['assertServerEnv'])
      expect(settled).toBe(false)
      expect(lines).toHaveLength(1)
      expect(JSON.parse(lines[0])).toMatchObject({
        level: 'error',
        event: 'config.invalid',
        err: { name: 'KunEnvError', message: envFailure.message }
      })
    })

    // PM2 的 cluster 模式接管了 stderr.write, 没配日志文件时不调回调: 不能因此留下一个不退的进程
    it('写出的回调一直不来时, 到时限照样退出', async () => {
      mockStartup(() => {
        throw envFailure
      })
      startFailing(false)
      // 不用 waitFor 等: 开着假时钟时它自己会拨表
      await vi.dynamicImportSettled()
      expect(lines).toHaveLength(1)
      expect(exit).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(999)
      expect(exit).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(exit).toHaveBeenCalledWith(1)
      expect(settled).toBe(false)
      expect(calls).toEqual(['assertServerEnv'])
    })

    it('加载 sharp 失败: 记一条 startup.failed 后退出, 不当成启动好了', async () => {
      mockStartup(validEnv)
      vi.doMock('sharp', () => {
        throw new Error("Cannot find package 'sharp'")
      })
      startFailing(true)
      await vi.dynamicImportSettled()
      expect(exit).toHaveBeenCalledTimes(1)
      expect(exit).toHaveBeenCalledWith(1)

      expect(calls).toEqual(['assertServerEnv'])
      expect(settled).toBe(false)
      expect(lines).toHaveLength(1)
      const record = JSON.parse(lines[0])
      expect(record).toMatchObject({ level: 'error', event: 'startup.failed' })
      // vitest 把工厂里抛的错包了一层, 原来的在 cause 里
      expect(record.err.cause.message).toBe("Cannot find package 'sharp'")
    })

    it('定时作业起不来: 记一条 startup.failed 后退出, 不留一个不起作业的 cron 进程', async () => {
      vi.stubEnv('KUN_ENABLE_CRON', 'true')
      mockStartup(validEnv)
      const handleKunJobShutdownSignals = vi.fn()
      vi.doMock('~/server/cron', () => ({
        startKunJobs: () => Promise.reject(new Error('作业名重复: moderation')),
        handleKunJobShutdownSignals
      }))
      startFailing(true)
      await vi.dynamicImportSettled()
      expect(exit).toHaveBeenCalledTimes(1)
      expect(exit).toHaveBeenCalledWith(1)

      expect(handleKunJobShutdownSignals).not.toHaveBeenCalled()
      expect(settled).toBe(false)
      expect(lines.map((line) => JSON.parse(line).event)).toEqual([
        'config.ready',
        'startup.failed'
      ])
      expect(JSON.parse(lines[1])).toMatchObject({
        level: 'error',
        app: 'cron',
        err: { message: '作业名重复: moderation' }
      })
    })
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
          cookie: 'kun-touchgal-token=SESSION-SECRET',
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
        path: '/api/game',
        method: 'POST',
        headers: { 'x-request-id': ['first', 'second'] }
      },
      {
        routerKind: 'App Router',
        routePath: '/api/game/route',
        routeType: 'route',
        revalidateReason: undefined
      } as never
    )
    const record = JSON.parse(lines[0])
    expect(record.fields).toEqual({
      path: '/api/game',
      method: 'POST',
      routePath: '/api/game/route',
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
