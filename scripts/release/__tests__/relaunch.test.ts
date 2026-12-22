import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { kunRelaunchDeploy, kunTakeDeployResumeSha } from '../relaunch'

const SHA = 'b'.repeat(40)
// 不带 NODE_ENV 的环境: ProcessEnv 的类型要求它在, 实际的进程环境里不一定有
const envOf = (env: Record<string, string>) =>
  env as unknown as NodeJS.ProcessEnv

describe('kunTakeDeployResumeSha', () => {
  it('取出交接的提交号并从环境里删掉', () => {
    const env = envOf({ KUN_DEPLOY_RESUME_SHA: SHA, PATH: '/bin' })

    expect(kunTakeDeployResumeSha(env)).toBe(SHA)
    expect(env).toEqual({ PATH: '/bin' })
  })

  it('人直接执行的部署没有交接的提交号', () => {
    expect(kunTakeDeployResumeSha(envOf({ PATH: '/bin' }))).toBeUndefined()
  })
})

describe('kunRelaunchDeploy', () => {
  let dir: string

  beforeEach(() => {
    dir = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'kun-relaunch-'))
    )
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  // PATH 里放一个假的 pnpm, 记下它拿到的参数、工作目录与环境, 再照 ending 结束
  const relaunchWith = (ending: string, ref?: string) => {
    const bin = path.join(dir, 'bin')
    fs.mkdirSync(bin)
    fs.writeFileSync(
      path.join(bin, 'pnpm'),
      `#!/bin/sh\nprintf '%s\\n' "$PWD" "$KUN_DEPLOY_RESUME_SHA" "$KEPT" "$@" > "${dir}/seen"\n${ending}\n`,
      { mode: 0o755 }
    )
    const env = envOf({ PATH: `${bin}:/usr/bin:/bin`, KEPT: 'kept' })
    const code = kunRelaunchDeploy({
      repoDir: dir,
      sha: SHA,
      ref,
      env
    })
    const seen = fs.readFileSync(path.join(dir, 'seen'), 'utf8')
    return { code, env, seen: seen.trimEnd().split('\n') }
  }

  it('在检出里执行 pnpm deploy:build, 带上原来的环境与交接的提交号', () => {
    const { code, env, seen } = relaunchWith('exit 0')

    expect(code).toBe(0)
    expect(seen).toEqual([dir, SHA, 'kept', 'deploy:build'])
    expect(env).not.toHaveProperty('KUN_DEPLOY_RESUME_SHA')
  })

  it('指定过版本时原样带上', () => {
    expect(relaunchWith('exit 0', 'v1.2.3').seen.slice(3)).toEqual([
      'deploy:build',
      'v1.2.3'
    ])
  })

  it.each([1, 2, 3])('退出码 %i 原样返回', (code) => {
    expect(relaunchWith(`exit ${code}`).code).toBe(code)
  })

  // 1 的意思是线上没有变化, 而被打断的部署可能停在切换的半途
  it('被信号结束时返回 128 + 信号编号, 不算成 1', () => {
    expect(relaunchWith('kill -TERM $$').code).toBe(143)
  })

  it('找不到 pnpm 时抛错', () => {
    expect(() =>
      kunRelaunchDeploy({
        repoDir: dir,
        sha: SHA,
        ref: undefined,
        env: envOf({ PATH: dir })
      })
    ).toThrow('ENOENT')
  })
})
