// pnpm deploy:rollback [发布 id]: 把线上切回一个旧发布 (不给 id 时是比在线发布更早、上线过且没被回滚过的
// 最新一个, 见 history.ts)。闸门与观察期与部署相同, 不过就切回原来的发布; 不清理旧发布。
// 退出码: 0 已回滚; 1 没有回滚 (前提不满足, 或目标没过闸门、已切回原来的); 3 切回原来的也出了问题,
// 线上可能没有在服务。
//
// 换回去的是代码与配置: 每个发布带着自己的 .env, 这期间改过的键 (轮换过的密码、改过的开关) 会变回
// 旧值。停应用之前拿它与在线的那一份比较, 有不同只列键名提醒; 不校验 .env、不连库, .env 坏了也要能回滚。
// 注意它不知道库走到了哪一步: 部署的 post 迁移 (删列、加约束) 在新发布上线之后才执行, 回滚到那之前构建的
// 发布时, 旧代码可能还在用已经删掉的东西
import path from 'path'
import { setTimeout as delay } from 'timers/promises'
import { kunFetchHealth, rollbackTo } from './activate'
import { isReleaseId, kunRepoReleaseLayout, releaseDirOf } from './layout'
import { assertShellNodeVersion, kunDeclaredNodeVersion } from './node'
import { createKunPm2, kunEcosystemApps } from './pm2'

const main = async () => {
  const args = process.argv.slice(2).filter((arg) => arg !== '--')
  const [target] = args
  if (args.length > 1 || (target !== undefined && !isReleaseId(target))) {
    console.error(
      '用法: pnpm deploy:rollback [发布 id], id 形如 20261126030405-fc8b626, pnpm deploy:list 列出现有的发布'
    )
    return 1
  }
  const repoDir = process.cwd()
  const expectedNode = kunDeclaredNodeVersion(repoDir)
  // 闸门发现进程的 Node 不对时会重启 PM2 守护进程, 新的守护进程用的是当前 shell 的 node
  assertShellNodeVersion(expectedNode)
  const apps = kunEcosystemApps(repoDir)
  const layout = kunRepoReleaseLayout(repoDir)
  const result = await rollbackTo(
    {
      layout,
      pm2: createKunPm2({ repoDir, apps }),
      apps,
      expectedNode,
      fetchHealth: kunFetchHealth,
      sleep: (ms) => delay(ms),
      log: (message) => console.log(message)
    },
    target
  )
  if (!result.ok) {
    console.error(`\n✗ ${result.id} 没有通过闸门: ${result.reason}`)
    if (result.rollbackFailed !== undefined) {
      console.error(
        `  切回原来在线的 ${result.rolledBackTo} 也出了问题: ${result.rollbackFailed}。线上可能没有在服务: 立刻用 pm2 ls 与 pnpm deploy:list 查看`
      )
      return 3
    }
    console.error(`  已切回原来在线的 ${result.rolledBackTo}`)
    return 1
  }
  console.log(`\n✓ 已回滚到 ${result.id} (原来在线的是 ${result.previous})`)
  console.log(
    '  代码与配置 (.env) 都换成了这个发布自带的, 库没有动: 这之后执行过的 post 迁移没有撤销。其中有删列、加约束的, 旧代码可能出错, 看一眼 db/migrations 里这期间的 post 迁移'
  )
  if (result.envChanged === null || result.envChanged.length > 0) {
    console.log(
      result.envChanged === null
        ? `  ⚠ 没能比较它与 ${result.previous} 的配置, 这期间改过的键现在是这个发布自带的值`
        : `  ⚠ 配置里这些键与 ${result.previous} 的不同, 现在是这个发布自带的值: ${result.envChanged.join(', ')}`
    )
    console.log(
      '    闸门只看 /api/health, 已经作废的密码或密钥它看不出来: 打开 /sitemap.xml 确认库连得上, Redis、S3、邮件这些键要各自试一次 (登录、上传、发信)'
    )
    console.log(
      `    要用新值就改 ${path.join(releaseDirOf(layout, result.id), '.env')} 再 pnpm start。同目录的 .env.production 与当前 shell 里导出的同名变量会盖过它; NEXT_PUBLIC_ 开头的构建时已写进包里, 改了不生效`
    )
  }
  return 0
}

main().then(
  (code) => {
    process.exitCode = code
  },
  (error: unknown) => {
    console.error(
      `\n✗ 没有回滚: ${error instanceof Error ? error.message : String(error)}`
    )
    process.exitCode = 1
  }
)
