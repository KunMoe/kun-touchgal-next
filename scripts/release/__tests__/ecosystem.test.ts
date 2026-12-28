import fs from 'fs'
import { createRequire } from 'module'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { kunReleaseLayout } from '../layout.cjs'
import { kunCanaryEnv } from '../canaryInputs'
import { QUEUE_TIMEOUT_MS } from '~/server/image/encodeLimit'
import { kunServerEnvSchemas } from '~/validations/env-schema'

const require = createRequire(import.meta.url)
const ecosystemPath = require.resolve('../../../ecosystem.config.cjs')
const repoDir = path.dirname(ecosystemPath)
const { currentLink } = kunReleaseLayout(repoDir)

interface App {
  name: string
  cwd: string
  script: string
  instances: number
  exp_backoff_restart_delay?: number
  max_restarts?: number
  min_uptime?: number
  max_memory_restart: string
  kill_timeout?: number
  node_args?: string
  env: Record<string, unknown>
}

interface DbPoolPlan {
  webPoolMax: number
  cronPoolMax: number
  total: number
}

interface Ecosystem {
  apps: App[]
  kunDbConnections: {
    budget: number
    plan: (input: {
      budget: number
      webInstances: number
      cronPoolMax: number
    }) => DbPoolPlan
  }
}

// ecosystem 在 require 时看一次 current 在不在: 每次都重新加载
const loadEcosystem = () => {
  delete require.cache[ecosystemPath]
  return require(ecosystemPath) as Ecosystem
}
const loadApps = () => loadEcosystem().apps

// 发布根在检出之外, 测试不去那里建目录: 只替换 ecosystem 对 current 的那一次 lstat
const stubCurrent = (state: 'present' | 'absent') => {
  const real = fs.lstatSync
  vi.spyOn(fs, 'lstatSync').mockImplementation(((target: fs.PathLike) => {
    if (String(target) !== currentLink) {
      return real(target)
    }
    if (state === 'absent') {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    }
    return { isSymbolicLink: () => true } as fs.Stats
  }) as typeof fs.lstatSync)
}

afterEach(() => {
  vi.restoreAllMocks()
  delete require.cache[ecosystemPath]
})

describe('ecosystem.config.cjs', () => {
  it('runs both apps from the current release when the link exists (dangling included: start fails loudly)', () => {
    stubCurrent('present')
    for (const app of loadApps()) {
      expect(app.cwd, app.name).toBe(currentLink)
      expect(app.script, app.name).toBe('./server.js')
    }
  })

  it('falls back to the legacy build in the checkout without current', () => {
    stubCurrent('absent')
    for (const app of loadApps()) {
      expect(app.cwd, app.name).toBe(repoDir)
      expect(app.script, app.name).toBe('./.next/standalone/server.js')
    }
  })

  it('looks for current next to the checkout, never inside it', () => {
    expect(path.relative(repoDir, currentLink).startsWith('..')).toBe(true)
  })
})

describe('起不来时的退避重启', () => {
  // PM2 在进程创建后的 min_uptime × max_restarts (默认 1 秒 × 16) 之内数到 max_restarts 次快速退出就标成
  // errored, 不再重启。前面几次等待加起来超过这个窗口才数不满, 端口被占几秒之后能自己恢复
  it('两个 app 都不会因为连着起不来而停在 errored', () => {
    stubCurrent('present')
    for (const app of loadApps()) {
      const maxRestarts = app.max_restarts ?? 16
      let delay = app.exp_backoff_restart_delay ?? 0
      let waited = 0
      for (let exits = 1; exits < maxRestarts; exits++) {
        waited += delay
        delay = Math.floor(Math.min(15_000, delay * 1.5))
      }
      expect(waited, app.name).toBeGreaterThan(
        (app.min_uptime ?? 1000) * maxRestarts
      )
    }
  })
})

describe('web 进程的内存上限与停止', () => {
  // 整串都要认得: 金丝雀不带 node_args, 写错的参数要到切换之后才让进程起不来, 自动换回上一版用的
  // 也是这份配置
  const heapLimitMb = (app: App) =>
    Number(/^--max-old-space-size=(\d+)$/.exec(app.node_args ?? '')?.[1])
  const restartLineMb = (app: App) =>
    Number(/^(\d+)G$/.exec(app.max_memory_restart)?.[1]) * 1024

  // 图片编码的内存在 V8 堆外, 实测编一次 4K 封面多占 400–660 MB: 两条线贴在一起的话, 堆还没到上限,
  // 一次编码就能让 PM2 把进程换掉
  it('堆上限写在 node_args 里, 与 PM2 的内存重启线之间留出编码封面的堆外内存', () => {
    stubCurrent('present')
    const web = loadApps().find((app) => app.env.KUN_ENABLE_CRON === 'false')!
    expect(heapLimitMb(web)).toBeGreaterThan(0)
    expect(restartLineMb(web) - heapLimitMb(web)).toBeGreaterThanOrEqual(700)
  })

  // 不写就是 PM2 默认的 1.6 秒: 越过重启线或部署时, 排队等编码的上传会被 SIGKILL 切断、回 502
  it('停 web 进程时等得到排队中的图片编码做完', () => {
    stubCurrent('present')
    const web = loadApps().find((app) => app.env.KUN_ENABLE_CRON === 'false')!
    expect(web.kill_timeout ?? 1600).toBeGreaterThanOrEqual(
      QUEUE_TIMEOUT_MS + 15_000
    )
  })

  // cluster 模式下 PM2 在进程起来之后才写入 env, 写在那里看着设了、实际没有生效
  it('不用 env 里的 NODE_OPTIONS', () => {
    stubCurrent('present')
    for (const app of loadApps()) {
      expect(app.env, app.name).not.toHaveProperty('NODE_OPTIONS')
    }
  })
})

// 一个进程只有一个连接池 (prisma/index.ts), 上限由这里注入: 本站最多占用的库连接数是这些值之和
describe('每个进程的库连接上限', () => {
  const poolMaxOf = (env: Record<string, unknown>) => {
    const result = kunServerEnvSchemas.dbPool.safeParse({
      KUN_DB_POOL_MAX: env.KUN_DB_POOL_MAX
    })
    return result.success ? result.data.max : null
  }

  // 没写的进程会悄悄退回缺省的 10; 写错的过不了启动闸门, 进程全部起不来
  it('两个 app 都显式给出, 值过得了启动闸门的校验', () => {
    stubCurrent('present')
    for (const app of loadApps()) {
      expect(app.env, app.name).toHaveProperty('KUN_DB_POOL_MAX')
      expect(poolMaxOf(app.env), app.name).toBe(Number(app.env.KUN_DB_POOL_MAX))
    }
  })

  // 合池之前一个 web 进程是两个各 10 条的池。现在的预算下 web 拿得到封顶的 20; 改了预算或实例数
  // 让它掉下来, 合池之后的容量就比原来小, 这条变红是要改的人知道这件事
  it('现在的预算下 web 进程的上限是封顶的 20, 不低于合池之前两个池的容量之和', () => {
    stubCurrent('present')
    const web = loadApps().find((app) => app.env.KUN_ENABLE_CRON === 'false')!
    expect(poolMaxOf(web.env)).toBe(20)
  })

  // 本站最多占用的库连接: 每个进程一个池, 上限之和。金丝雀是部署时多起的一个 web 进程
  it('各进程的上限之和 (含金丝雀) 不超过库给本站的连接预算', () => {
    stubCurrent('present')
    const { apps, kunDbConnections } = loadEcosystem()
    const total =
      apps.reduce(
        (sum, app) => sum + app.instances * (poolMaxOf(app.env) ?? Infinity),
        0
      ) + Number(kunCanaryEnv(repoDir).KUN_DB_POOL_MAX)
    expect(total).toBeLessThanOrEqual(kunDbConnections.budget)
    // 2026-12-06 实测生产库的 max_connections 是 1000, 超级用户保留 5 条: 预算不可能比它们的差更大
    expect(kunDbConnections.budget).toBeLessThanOrEqual(995)
  })

  // 算式的输入必须是 app 真正的实例数: 实例数另写一个字面量的话, 上限之和就与预算脱钩了
  it('注入的上限就是按两个 app 的实际实例数从预算算出来的', () => {
    stubCurrent('present')
    const { apps, kunDbConnections } = loadEcosystem()
    const web = apps.find((app) => app.env.KUN_ENABLE_CRON === 'false')!
    const cron = apps.find((app) => app.env.KUN_ENABLE_CRON === 'true')!
    expect(cron.instances).toBe(1)
    const planned = kunDbConnections.plan({
      budget: kunDbConnections.budget,
      webInstances: web.instances,
      cronPoolMax: poolMaxOf(cron.env)!
    })
    expect(poolMaxOf(web.env)).toBe(planned.webPoolMax)
    expect(poolMaxOf(cron.env)).toBe(planned.cronPoolMax)
  })

  it('金丝雀拿到的上限与 web 进程相同', () => {
    stubCurrent('present')
    const web = loadApps().find((app) => app.env.KUN_ENABLE_CRON === 'false')!
    expect(kunCanaryEnv(repoDir).KUN_DB_POOL_MAX).toBe(web.env.KUN_DB_POOL_MAX)
  })

  // PostgreSQL 把超过 63 字节的 application_name 截断 (prisma/index.ts 拼的 kun:<app 名>:<实例号>)
  it('app 名拼出的 application_name 不会被库截断', () => {
    stubCurrent('present')
    for (const app of loadApps()) {
      expect(
        Buffer.byteLength(`kun:${app.name}:${app.instances - 1}`),
        app.name
      ).toBeLessThan(64)
    }
  })
})

// 值在库上的效果由 prisma/__tests__/sessionOptions.db.test.ts 守护
describe('库连接的会话参数', () => {
  const shared = '-c client_connection_check_interval=2000 -c jit=off'

  // 漏了哪个进程, 它超时的事务就会在库端留下等锁的后端, 上限之和不再管得住连接数。语句时限在这里只写给
  // web, cron 受不受限由库自己的配置决定
  it('两个 app 都带着共用的参数, 语句时限只有 web 带', () => {
    stubCurrent('present')
    const optionsOf = (cron: 'true' | 'false') =>
      loadApps().find((app) => app.env.KUN_ENABLE_CRON === cron)!.env.PGOPTIONS
    expect(optionsOf('false')).toBe(`${shared} -c statement_timeout=30000`)
    expect(optionsOf('true')).toBe(shared)
  })

  it('金丝雀带着与 web 相同的一份', () => {
    stubCurrent('present')
    const web = loadApps().find((app) => app.env.KUN_ENABLE_CRON === 'false')!
    expect(kunCanaryEnv(repoDir).PGOPTIONS).toBe(web.env.PGOPTIONS)
  })
})

describe('库连接预算的算式', () => {
  const plan = (budget: number, webInstances = 16, cronPoolMax = 10) =>
    loadEcosystem().kunDbConnections.plan({
      budget,
      webInstances,
      cronPoolMax
    })

  it('预算宽裕时 web 进程封顶在 20, 不随预算涨', () => {
    expect(plan(700)).toEqual({ webPoolMax: 20, cronPoolMax: 10, total: 350 })
    expect(plan(5000).webPoolMax).toBe(20)
  })

  // 16 个 web 进程加一个金丝雀平分扣掉 cron 之后的余量, 向下取整
  it('预算吃紧时按 web 进程数加一 (金丝雀) 平分', () => {
    expect(plan(150)).toEqual({ webPoolMax: 8, cronPoolMax: 10, total: 146 })
    expect(plan(78).webPoolMax).toBe(4)
  })

  it('每个 web 进程分不到 4 条时拒绝出配置, 不硬压上限', () => {
    expect(() => plan(77)).toThrow('max_connections')
    expect(() => plan(0)).toThrow('max_connections')
  })

  it('任何出得了配置的预算与实例数, 总和都不超过预算', () => {
    for (const webInstances of [1, 4, 16, 32]) {
      for (let budget = 0; budget <= 800; budget += 7) {
        let result: DbPoolPlan
        try {
          result = plan(budget, webInstances)
        } catch {
          continue
        }
        expect(result.total, `${budget} / ${webInstances}`).toBe(
          result.webPoolMax * (webInstances + 1) + result.cronPoolMax
        )
        expect(result.total, `${budget} / ${webInstances}`).toBeLessThanOrEqual(
          budget
        )
        expect(result.webPoolMax).toBeGreaterThanOrEqual(4)
      }
    }
  })
})
