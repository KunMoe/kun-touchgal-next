// 部署脚本更新检出之后换新进程接着跑 (为什么要换见 ../deployChain.ts 文件头)。两个进程之间只靠
// 「pnpm deploy:build 加原来的参数」与下面这个环境变量交接: 切到还没有这一步的旧版本时, 它的脚本
// 不认识这个变量, 照原来的参数从头跑一遍, 结果一样
import { spawnSync } from 'child_process'
import { constants } from 'os'

// 上一个进程把检出更新到的提交号。只在两个进程之间传, 不是配置项, 不写进 .env
const RESUME_SHA_ENV = 'KUN_DEPLOY_RESUME_SHA'

// 取出来就从环境里删掉: 留着会被带进构建, 再经 PM2 的命令带进在线进程
export const kunTakeDeployResumeSha = (env: NodeJS.ProcessEnv) => {
  const sha = env[RESUME_SHA_ENV]
  delete env[RESUME_SHA_ENV]
  return sha
}

interface KunRelaunchOptions {
  repoDir: string
  sha: string
  ref: string | undefined
  env: NodeJS.ProcessEnv
}

// 退出码原样带回来: 1 / 2 / 3 各有含义。被信号结束的没有退出码, 照 shell 的惯例记 128 + 信号编号,
// 不能算成 1 (1 的意思是线上没有变化, 而它可能停在切换的半途)
export const kunRelaunchDeploy = ({
  repoDir,
  sha,
  ref,
  env
}: KunRelaunchOptions) => {
  const args = ['deploy:build', ...(ref === undefined ? [] : [ref])]
  const { status, signal, error } = spawnSync('pnpm', args, {
    cwd: repoDir,
    stdio: 'inherit',
    env: { ...env, [RESUME_SHA_ENV]: sha }
  })
  if (error) {
    throw error
  }
  return status ?? 128 + (signal ? constants.signals[signal] : 0)
}
