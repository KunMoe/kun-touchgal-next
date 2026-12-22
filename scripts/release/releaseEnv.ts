// 每个发布带着自己的一份配置: 构建时 Next 把检出当时的 .env 与 .env.production 复制进 standalone, 在线
// 进程从那里取配置 (启动它们的 shell 里导出的同名变量会盖过)。所以换 current 就连配置一起换, 回滚会把
// 这期间改过的键 (轮换过的密码、改过的开关) 变回目标自带的值。这里比较两个发布的配置, 只交出键名: 值里
// 有密钥, 不进终端与日志
import fs from 'fs'
import path from 'path'
import { parse } from 'dotenv'
import { releaseDirOf } from './layout'
import type { ReleaseId, ReleaseLayout } from './layout'

// standalone 里会有的两份, 后面的盖过前面的 (与 Next 在生产模式下的优先级相同)
const RELEASE_ENV_FILES = ['.env', '.env.production']
// 组装时写进去的 (assemble.ts), 每个发布都不同
const ASSEMBLED_KEYS = new Set(['KUN_RELEASE_ID', 'KUN_RELEASE_SHA'])

// 组装保证每个发布都有 .env, 读不到就抛错; .env.production 可以没有
const readReleaseEnv = (dir: string): Map<string, string> => {
  const env = new Map<string, string>()
  for (const name of RELEASE_ENV_FILES) {
    let raw: string
    try {
      raw = fs.readFileSync(path.join(dir, name), 'utf8')
    } catch (error) {
      if (
        name !== '.env' &&
        (error as NodeJS.ErrnoException).code === 'ENOENT'
      ) {
        continue
      }
      throw error
    }
    for (const [key, value] of Object.entries(parse(raw))) {
      env.set(key, value)
    }
  }
  return env
}

// 两个发布的配置里取值不同、或只有一边有的键, 按字母序
export const diffReleaseEnv = (
  layout: ReleaseLayout,
  a: ReleaseId,
  b: ReleaseId
): string[] => {
  const left = readReleaseEnv(releaseDirOf(layout, a))
  const right = readReleaseEnv(releaseDirOf(layout, b))
  return [...new Set([...left.keys(), ...right.keys()])]
    .filter((key) => !ASSEMBLED_KEYS.has(key))
    .filter((key) => left.get(key) !== right.get(key))
    .sort()
}
