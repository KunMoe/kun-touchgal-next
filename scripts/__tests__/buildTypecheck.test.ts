import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { execSyncMock } = vi.hoisted(() => ({ execSyncMock: vi.fn() }))

vi.mock('child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('child_process')>()),
  execSync: execSyncMock
}))

// 脚本一导入就执行, 每个用例重新导入一次
const runBuildTypecheck = () => import('~/scripts/buildTypecheck')

const failOn = (prefix: string, message: string) =>
  execSyncMock.mockImplementation((command: string) => {
    if (command.startsWith(prefix)) {
      throw new Error(message)
    }
  })

describe('scripts/buildTypecheck', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.resetModules()
    // 跑测试的 shell 里带着这个开关时, 用例照样从「没设」出发
    vi.stubEnv('KUN_DEPLOY_BUILD_SKIP_CHECKS', undefined)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  // 两次调用的输出都直通终端 (tsc 的诊断写在 stdout, 抛出的错误里没有);
  // next typegen 带着调用方的环境 (PATH、构建目录), 只把 NODE_ENV 换成 production
  it('先在 production 下生成路由类型, 再用 tsc 从头检查', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('KUN_NEXT_DIST_DIR', '.next-deploy')

    await runBuildTypecheck()

    expect(execSyncMock.mock.calls).toEqual([
      [
        'next typegen',
        {
          stdio: 'inherit',
          env: {
            ...process.env,
            NODE_ENV: 'production',
            KUN_NEXT_DIST_DIR: '.next-deploy'
          }
        }
      ],
      ['tsc --noEmit --incremental false', { stdio: 'inherit' }]
    ])
  })

  // 没有生成出来的校验文件, 路由导出的签名就没人查: 不拿残缺的类型接着跑 tsc
  it('路由类型生成失败时抛错, 不接着检查', async () => {
    failOn('next typegen', 'typegen 失败')

    await expect(runBuildTypecheck()).rejects.toThrow('typegen 失败')
    expect(execSyncMock).toHaveBeenCalledTimes(1)
  })

  it('类型检查不过时抛错', async () => {
    failOn('tsc ', 'tsc 以 2 退出')

    await expect(runBuildTypecheck()).rejects.toThrow('tsc 以 2 退出')
  })

  it('KUN_DEPLOY_BUILD_SKIP_CHECKS=true 时跳过', async () => {
    vi.stubEnv('KUN_DEPLOY_BUILD_SKIP_CHECKS', 'true')

    await runBuildTypecheck()

    expect(execSyncMock).not.toHaveBeenCalled()
  })

  it.each(['false', '0', ''])(
    'KUN_DEPLOY_BUILD_SKIP_CHECKS=%j 时照常检查',
    async (value) => {
      vi.stubEnv('KUN_DEPLOY_BUILD_SKIP_CHECKS', value)

      await runBuildTypecheck()

      expect(execSyncMock).toHaveBeenCalledTimes(2)
    }
  )

  // next.config.ts 关掉了 next build 自带的类型检查: 构建的类型检查只剩这个脚本。
  // 它不排在 next build 之前, 或者失败了构建照常往下走, 构建就不做任何类型检查
  it('挂在 next build 之前, 失败即不构建', () => {
    const { scripts } = JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../../package.json', import.meta.url)),
        'utf-8'
      )
    )

    expect(scripts.build).toBe(
      'esno scripts/buildTypecheck.ts && NODE_ENV=production next build'
    )
  })
})
