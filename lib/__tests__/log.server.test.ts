import { SqlQueryError } from '@prisma/orm-family-sql/errors'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KUN_LOG_EVENTS, kunLog } from '~/lib/log.server'

type Written = { stream: 'stdout' | 'stderr'; record: Record<string, unknown> }

let written: Written[]

const capture = (stream: 'stdout' | 'stderr') =>
  vi.spyOn(process[stream], 'write').mockImplementation((chunk: unknown) => {
    const text = String(chunk)
    expect(text.endsWith('\n')).toBe(true)
    expect(text.indexOf('\n')).toBe(text.length - 1)
    written.push({ stream, record: JSON.parse(text) })
    return true
  })

beforeEach(() => {
  written = []
  capture('stdout')
  capture('stderr')
  // 节流状态是模块级的: 每个用例跳到新的时刻, 上一个用例的窗口都已过期
  vi.useFakeTimers()
  vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000 * (1 + Math.random()))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('kunLog', () => {
  it('每条一行 JSON, 信封齐全, 字段嵌套在 fields 里', () => {
    vi.stubEnv('NODE_APP_INSTANCE', '3')
    vi.stubEnv('KUN_RELEASE_SHA', 'abc123')
    kunLog('route.violation', {
      method: 'POST',
      path: '/api/x',
      uid: 7,
      violation: 'unique'
    })
    expect(written).toHaveLength(1)
    const [{ stream, record }] = written
    expect(stream).toBe('stderr')
    expect(record).toEqual({
      ts: new Date().toISOString(),
      level: 'warn',
      event: 'route.violation',
      app: 'cli',
      pid: process.pid,
      instance: '3',
      release: 'abc123',
      fields: { method: 'POST', path: '/api/x', uid: 7, violation: 'unique' }
    })
  })

  it('级别取自登记表: info 写 stdout, warn / error 写 stderr', () => {
    kunLog('job.shutdown_signal', { signal: 'SIGINT' })
    kunLog('search.enqueue_failed', { gameId: 1 })
    expect(written.map(({ stream, record }) => [stream, record.level])).toEqual(
      [
        ['stdout', 'info'],
        ['stderr', 'error']
      ]
    )
  })

  it('app 按运行环境: Next 之外是 cli, cron 进程是 cron, 其余是 web', () => {
    kunLog('job.shutdown_signal', {})
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    kunLog('job.shutdown_signal', {})
    vi.stubEnv('KUN_ENABLE_CRON', 'true')
    kunLog('job.shutdown_signal', {})
    expect(written.map(({ record }) => record.app)).toEqual([
      'cli',
      'web',
      'cron'
    ])
  })

  it('没登记的字段在运行时丢弃, undefined 不写出, 字符串截到 256', () => {
    const fields = {
      method: 'GET',
      path: 'x'.repeat(300),
      uid: undefined,
      headers: { cookie: 'kun-touchgal-token=secret' },
      email: 'a@b.c'
    }
    kunLog('route.violation', fields)
    const record = written[0].record
    expect(record.fields).toEqual({
      method: 'GET',
      path: `${'x'.repeat(256)}…`
    })
    expect(JSON.stringify(record)).not.toContain('secret')
    expect(JSON.stringify(record)).not.toContain('a@b.c')
  })

  it('类型拦不住的对象值只留字符串形式', () => {
    kunLog('route.violation', { path: { nested: 1 } as never })
    expect(written[0].record.fields).toEqual({ path: '[object Object]' })
  })

  it('err 只留 name / message / code / digest / 前 15 帧调用栈与一层 cause', () => {
    const cause = Object.assign(new Error('pool exhausted'), {
      code: 'ECONNREFUSED',
      cause: new Error('deeper')
    })
    const error = Object.assign(new Error('boom'), {
      code: 'E_BOOM',
      digest: '12345',
      extra: { modelName: 'user' },
      cause
    })
    error.stack = [
      'Error: boom',
      '  with a second message line',
      ...Array.from({ length: 20 }, (_, i) => `    at frame${i} (file.ts:${i})`)
    ].join('\n')
    kunLog('search.drain_failed', {}, error)
    const err = written[0].record.err as Record<string, unknown>
    expect(err).toEqual({
      name: 'Error',
      message: 'boom',
      code: 'E_BOOM',
      digest: '12345',
      stack: Array.from(
        { length: 15 },
        (_, i) => `at frame${i} (file.ts:${i})`
      ),
      cause: { name: 'Error', message: 'pool exhausted', code: 'ECONNREFUSED' }
    })
    expect(JSON.stringify(written[0].record)).not.toContain('modelName')
  })

  it('数据库错误留下 SQLSTATE, 不留 detail 里撞上的值', () => {
    const message =
      'duplicate key value violates unique constraint "user_email_key"'
    const detail = 'Key (email)=(kun@example.com) already exists.'
    kunLog(
      'search.drain_failed',
      {},
      new SqlQueryError(message, {
        sqlState: '23505',
        constraint: 'user_email_key',
        detail,
        cause: Object.assign(new Error(message), { code: '23505', detail })
      })
    )
    expect(written[0].record.err).toMatchObject({
      name: 'SqlQueryError',
      message,
      cause: { message, code: '23505' }
    })
    expect(JSON.stringify(written[0].record)).not.toContain('kun@example.com')
  })

  it('message 截到 2000; 调用栈不带首行, 截断不会被栈绕过', () => {
    const long = `${'参数'.repeat(1500)}`
    const error = new Error(long)
    kunLog('search.drain_failed', {}, error)
    const err = written[0].record.err as { message: string; stack: string[] }
    expect(err.message).toHaveLength(2001)
    expect(err.stack.every((frame) => frame.startsWith('at '))).toBe(true)
    expect(JSON.stringify(err.stack)).not.toContain('参数')
  })

  it('不是 Error 的值按字符串记 message', () => {
    kunLog('search.drain_failed', {}, 'plain reason')
    kunLog('search.drain_failed', {}, { reason: 'x' })
    expect(written.map(({ record }) => record.err)).toEqual([
      { message: 'plain reason' },
      { message: '[object Object]' }
    ])
  })

  it('节流: 同一窗口只放行第一条, 下一条放行时带上压下的条数; 按 throttleBy 的值分开计', () => {
    kunLog('cache.degraded', { ns: 'a', op: 'read' })
    kunLog('cache.degraded', { ns: 'a', op: 'write' })
    kunLog('cache.degraded', { ns: 'a', op: 'read' })
    kunLog('cache.degraded', { ns: 'b', op: 'read' })
    expect(written.map(({ record }) => record.fields)).toEqual([
      { ns: 'a', op: 'read' },
      { ns: 'b', op: 'read' }
    ])
    vi.advanceTimersByTime(60_000)
    kunLog('cache.degraded', { ns: 'a', op: 'read' })
    kunLog('cache.degraded', { ns: 'b', op: 'read' })
    expect(written.slice(2).map(({ record }) => record.suppressed)).toEqual([
      2,
      undefined
    ])
  })

  it('没有 throttleBy 的节流事件整体共用一个窗口', () => {
    kunLog('abuse.budget_unavailable', { policies: 'comment.create' })
    kunLog('abuse.budget_unavailable', { policies: 'report.create' })
    expect(written).toHaveLength(1)
  })

  it('不节流的事件每条都写', () => {
    kunLog('search.enqueue_failed', { gameId: 1 })
    kunLog('search.enqueue_failed', { gameId: 1 })
    expect(written).toHaveLength(2)
  })

  it('永不抛出: 读错误对象时抛错, 退化为只有事件与级别的一行', () => {
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error('getter exploded')
        }
      }
    )
    expect(() => kunLog('search.drain_failed', {}, hostile)).not.toThrow()
    expect(written[0].record).toEqual({
      ts: new Date().toISOString(),
      level: 'error',
      event: 'search.drain_failed',
      serializeFailed: true
    })
  })

  it('永不抛出: 绕过类型传进没登记的事件名, 按 error 记一行降级', () => {
    expect(() => kunLog('no.such_event' as never, {})).not.toThrow()
    expect(written[0]).toMatchObject({
      stream: 'stderr',
      record: { level: 'error', event: 'no.such_event', serializeFailed: true }
    })
  })

  it('err 的 name / code / digest 截到 256, 每帧截到 512', () => {
    const error = Object.assign(new Error('x'), {
      name: 'N'.repeat(5000),
      code: 'C'.repeat(5000),
      digest: 'D'.repeat(5000)
    })
    error.stack = `Error: x\n    at ${'f'.repeat(5000)} (file.ts:1)`
    kunLog('search.drain_failed', {}, error)
    const err = written[0].record.err as Record<string, unknown>
    expect((err.name as string).length).toBe(257)
    expect((err.code as string).length).toBe(257)
    expect((err.digest as string).length).toBe(257)
    expect((err.stack as string[])[0].length).toBe(513)
  })

  it('dep.redis_ready 不节流: 连上就记, 不会被上一条压下', () => {
    kunLog('dep.redis_ready')
    kunLog('dep.redis_ready')
    expect(written).toHaveLength(2)
  })

  it('没有字段的事件只收空对象 (类型层面)', () => {
    // @ts-expect-error 没登记字段的事件不收任何键
    kunLog('s3.drain_failed', { key: 'patch/1' })
    expect(written[0].record.fields).toEqual({})
  })

  it('永不抛出: 写入本身抛错也吞掉', () => {
    vi.mocked(process.stderr.write).mockImplementation(() => {
      throw new Error('EPIPE')
    })
    expect(() => kunLog('search.drain_failed', {})).not.toThrow()
  })
})

describe('KUN_LOG_EVENTS', () => {
  it('throttleBy 只指向本事件登记的字段, 节流窗口为正', () => {
    for (const [event, spec] of Object.entries(KUN_LOG_EVENTS)) {
      const { fields, throttleBy, throttleMs } = spec as {
        fields: readonly string[]
        throttleBy?: string
        throttleMs?: number
      }
      if (throttleBy !== undefined) {
        expect(fields, event).toContain(throttleBy)
        expect(throttleMs, event).toBeGreaterThan(0)
      }
      expect(new Set(fields).size, event).toBe(fields.length)
    }
  })

  // 登出是游客入口: 凭一张验签成立的令牌, 会话服务不可用期间每个登出请求都会写一行。
  // 这个事件必须节流, 不能退回每次都写
  it('auth.session_revoke_failed 按 reason 节流', () => {
    expect(KUN_LOG_EVENTS['auth.session_revoke_failed']).toMatchObject({
      throttleMs: 60 * 1000,
      throttleBy: 'reason'
    })
  })

  it('事件名是「领域.事件」的小写形式', () => {
    for (const event of Object.keys(KUN_LOG_EVENTS)) {
      expect(event).toMatch(/^[a-z0-9]+\.[a-z0-9_]+$/)
    }
  })
})
