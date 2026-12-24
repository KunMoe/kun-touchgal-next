import { EventEmitter } from 'events'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { pools, layer } = vi.hoisted(() => ({
  pools: [] as { options: Record<string, unknown>; pool: EventEmitter }[],
  // 每一层看到的 Prisma 错误类: 外部包每个进程只加载一份, 各层拿到同一个类
  layer: { sqlQueryError: class {} as unknown }
}))

vi.mock('pg', async () => {
  const { EventEmitter } = await import('events')
  return {
    default: {
      Client: class {
        query() {}
      },
      Pool: class extends EventEmitter {
        constructor(options: Record<string, unknown>) {
          super()
          pools.push({ options, pool: this })
        }
      }
    }
  }
})
vi.mock('~/prisma/createClient', () => ({ createKunPrismaClient: () => ({}) }))
vi.mock('@prisma/orm-family-sql/errors', () => ({
  get SqlQueryError() {
    return layer.sqlQueryError
  }
}))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

const DATABASE_URL = 'postgresql://kun:kun@127.0.0.1:1/kun'
const slots = globalThis as unknown as Record<symbol, unknown>
const SLOT = Symbol.for('kun.process.prisma')

// 模块再求值一次, 进程级的槽留着: Turbopack 的另一层 (另一份模块缓存, 同一个 globalThis)
const loadLayer = async () => {
  vi.resetModules()
  return import('~/prisma/index')
}

// 一个全新的进程: 槽也清掉。库地址与 PM2 的两个身份变量不取本机 .env 与 shell 里的
const loadProcess = async (env: Record<string, string | undefined> = {}) => {
  delete slots[SLOT]
  pools.length = 0
  vi.stubEnv('KUN_DATABASE_URL', DATABASE_URL)
  for (const key of ['KUN_DB_POOL_MAX', 'name', 'NODE_APP_INSTANCE']) {
    vi.stubEnv(key, env[key])
  }
  return loadLayer()
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('应用的 PG 连接池', () => {
  // 对端消失时挂着的查询要能报错: 心跳租约下, 等下去的作业会一直占着它的锁
  it('开 TCP keepalive, 空闲 10 秒后发首个探测', async () => {
    await loadProcess()
    expect(pools).toHaveLength(1)
    expect(pools[0].options).toMatchObject({
      connectionString: DATABASE_URL,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000
    })
  })

  // 没有名字的语句库每次都重新解析、重新做计划 (prisma/pgClient.ts)
  it('用按 SQL 文本给语句命名的连接', async () => {
    await loadProcess()
    const { KunPgClient } = await import('~/prisma/pgClient')
    expect(pools[0].options.Client).toBe(KunPgClient)
  })

  it('空闲连接上的错误记 dep.pg_pool_error, 不让进程因未监听的 error 事件退出', async () => {
    await loadProcess()
    const { kunLog } = await import('~/lib/log.server')
    const error = new Error(
      'terminating connection due to administrator command'
    )
    expect(() => pools[0].pool.emit('error', error)).not.toThrow()
    expect(kunLog).toHaveBeenCalledWith('dep.pg_pool_error', {}, error)
  })
})

describe('每个进程一个池', () => {
  // 页面层与 Route Handler 层各求值一次本模块: 第二次不得再建池, 两层拿到同一个 client
  it('模块被再求值时不再建池, 导出的是同一个 prisma', async () => {
    const first = await loadProcess()
    const second = await loadLayer()
    const third = await loadLayer()
    expect(second).not.toBe(first)
    expect(pools).toHaveLength(1)
    expect(second.prisma).toBe(first.prisma)
    expect(third.prisma).toBe(first.prisma)
    // 池上的 error 监听也只挂一次: 每层各挂一个的话, 一次连接错误会记两三条日志
    expect(pools[0].pool.listenerCount('error')).toBe(1)
  })

  it('生产环境同样只建一个池', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const first = await loadProcess()
    const second = await loadLayer()
    expect(pools).toHaveLength(1)
    expect(second.prisma).toBe(first.prisma)
  })

  // 共享的前提: 两层的错误类是同一个 (Prisma 的运行时包都是外部包)。前提不成立时宁可在加载时就失败,
  // 也不要让别的层构造的 client 抛出本层认不出的错误、收到本层拼的条件时报奇怪的错
  it('另一层的 Prisma 错误类与构造方的不是同一个时, 加载即抛错', async () => {
    const shared = layer.sqlQueryError
    await loadProcess()
    layer.sqlQueryError = class {}
    try {
      await expect(loadLayer()).rejects.toThrow('不是同一个类')
    } finally {
      layer.sqlQueryError = shared
    }
    await expect(loadLayer()).resolves.toHaveProperty('prisma')
  })
})

// 库地址照旧原样交给 pg: 缺了也不在加载时失败, 没有 .env 的检出 (worktree) 里不查库的测试照常能跑
describe('库地址', () => {
  it('环境里没有 KUN_DATABASE_URL 时加载不抛错', async () => {
    delete slots[SLOT]
    pools.length = 0
    vi.stubEnv('KUN_DATABASE_URL', undefined)
    await expect(loadLayer()).resolves.toHaveProperty('prisma')
    expect(pools).toHaveLength(1)
  })
})

describe('连接池上限: KUN_DB_POOL_MAX', () => {
  it('不设时是 10', async () => {
    await loadProcess()
    expect(pools[0].options.max).toBe(10)
  })

  it('取环境里给的值', async () => {
    await loadProcess({ KUN_DB_POOL_MAX: '20' })
    expect(pools[0].options.max).toBe(20)
  })

  // 构造失败不占槽: 留一个半成品在槽里, 之后求值的那一层会把它当成建好的运行时拿去用
  it.each(['0', '51', '', '1.5', '20abc', '-1'])(
    '拒绝 %j, 不带着错的上限建池, 也不占槽',
    async (value) => {
      await expect(loadProcess({ KUN_DB_POOL_MAX: value })).rejects.toThrow(
        'KUN_DB_POOL_MAX'
      )
      expect(pools).toHaveLength(0)
      expect(Object.hasOwn(slots, SLOT)).toBe(false)
    }
  )
})

describe('连接的 application_name: 让 pg_stat_activity 按进程归因', () => {
  it('PM2 管的进程是 kun:<app 名>:<实例号>', async () => {
    await loadProcess({ name: 'kun-touchgal-next', NODE_APP_INSTANCE: '7' })
    expect(pools[0].options.application_name).toBe('kun:kun-touchgal-next:7')
  })

  it('不在 PM2 下的进程 (金丝雀、dev、脚本) 是 kun:pid:<进程号>', async () => {
    await loadProcess()
    expect(pools[0].options.application_name).toBe(`kun:pid:${process.pid}`)
  })

  it('有 app 名却没有实例号时用进程号顶上', async () => {
    await loadProcess({ name: 'kun-touchgal-next' })
    expect(pools[0].options.application_name).toBe(
      `kun:kun-touchgal-next:${process.pid}`
    )
  })
})
