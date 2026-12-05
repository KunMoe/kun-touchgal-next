import fs from 'fs'
import { createRequire } from 'module'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { kunReleaseLayout } from '../layout.cjs'
import { kunCanaryEnv } from '../canaryInputs'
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
  env: Record<string, unknown>
}

// ecosystem 在 require 时看一次 current 在不在: 每次都重新加载
const loadApps = () => {
  delete require.cache[ecosystemPath]
  return (require(ecosystemPath) as { apps: App[] }).apps
}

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

// 一个进程只有一个连接池 (prisma/index.ts), 上限由这里注入: 本站最多占用的库连接数是这些值之和
describe('每个进程的库连接上限', () => {
  const poolMaxOf = (env: Record<string, unknown>) => {
    const result = kunServerEnvSchemas.db.safeParse({
      KUN_DATABASE_URL: 'postgresql://kun:kun@127.0.0.1:1/kun',
      KUN_DB_POOL_MAX: env.KUN_DB_POOL_MAX
    })
    return result.success ? result.data.poolMax : null
  }

  // 没写的进程会悄悄退回缺省的 10; 写错的过不了启动闸门, 进程全部起不来
  it('两个 app 都显式给出, 值过得了启动闸门的校验', () => {
    stubCurrent('present')
    for (const app of loadApps()) {
      expect(app.env, app.name).toHaveProperty('KUN_DB_POOL_MAX')
      expect(poolMaxOf(app.env), app.name).toBe(Number(app.env.KUN_DB_POOL_MAX))
    }
  })

  // 合池之前一个 web 进程是两个各 10 条的池: 上限不低于 20, 合池才不会让请求更早排队
  it('web 进程的上限不低于合池之前两个池的容量之和', () => {
    stubCurrent('present')
    const web = loadApps().find((app) => app.env.KUN_ENABLE_CRON === 'false')!
    expect(poolMaxOf(web.env)).toBeGreaterThanOrEqual(20)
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
