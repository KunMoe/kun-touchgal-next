// deploy:build 的步骤编排。真正执行命令、组装发布、跑金丝雀、切换 PM2 的是 deployBuild.ts 与
// scripts/release/, 这里只定顺序和每一步失败时怎么办, 所以能用假的依赖测试。
//
// 在线发布在检出之外 (scripts/release/layout.cjs), 所以检出可以随意改写: 切到目标版本、
// pnpm install --frozen-lockfile、删构建目录都在链上自动执行, 不再靠人记得。构建好的 standalone
// 先在构建里自检 (postbuild 的 verifyRelease), 移进发布根之后在备用端口上整个跑起来冒烟 (金丝雀),
// 都通过才停掉线上的进程; 切换之后再过健康闸门, 不过就自动换回上一版。
//
// 部署脚本自己也在检出里, 更新检出时内存里的仍是旧版本: 拿旧的金丝雀清单、旧的 .env 规则去查新构建,
// 会把好的版本拦下。所以检出一变, 这个进程只再做装依赖之前的核对与装依赖 (新脚本可能要新的依赖),
// 其余的交给用刚检出的脚本新起的进程 (release/relaunch.ts)。新进程不再更新检出, 所以至多换一次
//
// 库的结构只由 db/migrations 推进, 部署链不执行 prisma:push 或 prisma db update。漏写迁移、库被手工改过,
// 不会再被悄悄抹平: 没有待执行的 post 迁移时由构建之前的全量校验挡下; 有的时候构建之前
// 只挡得住缺表缺列, 其余差异要到 post 之后的收尾校验才报出来 (那时新构建已上线)
//
// 搜索索引的定义也随部署下发 (server/search/indexAdmin.ts): 扩张 (新的可排序 / 可过滤字段)
// 在切换之前, 收缩在切换之后; 切换之后再对账一次, 文档形状变了就由 cron 的 drain 重写, 已隔离
// 的行也在这时复位重试一次 (被拒的原因多半要靠一次部署修好)。线上 settings 以代码为准: 在线上
// 手工改过的声明键会被下一次部署覆盖。搜索是可选特性, 这几步失败只告警、不中止部署, 也不改变
// 退出码; 未配置 Meilisearch 时命令自己跳过

export interface KunDeployChainDeps {
  // 要部署的版本 (分支、标签或提交号); 不给就是在当前分支上 git pull --ff-only
  ref?: string
  // 上一个进程已经把检出更新到的提交号。给了就从那里接着跑, 不再更新检出
  resumeSha?: string
  // 执行一条命令, 失败时抛错
  run: (command: string) => void
  // 执行一条命令并返回它的标准输出, 失败时抛错
  capture: (command: string) => string
  // 按目标版本的规则校验并加载检出的 .env, 不通过时抛错
  loadEnv: () => Promise<void>
  // 检出切到目标版本之后、装依赖之前的核对 (shell 的 Node 与 .node-version), 不通过时抛错
  preflight: () => void
  // 用刚检出的部署脚本新起一个进程接着跑, 等它结束, 返回它的退出码
  relaunch: (sha: string) => number
  build: () => void
  // 把构建好的 standalone 移进发布根, 返回发布 id
  assemble: () => string
  // 在备用端口上跑这个发布并冒烟, 不通过时删掉这个发布并抛错
  canary: (releaseId: string) => Promise<void>
  // 停掉线上进程、切到这个发布并过健康闸门; 不过时已经换回上一版, 再抛错
  activate: (releaseId: string) => Promise<void>
}

// 走到切换之后才会有的三种结局。之前任何一步失败都直接抛错: 线上不受影响 (切换没过闸门时已换回上一版)
export type KunDeployChainOutcome =
  | 'ok'
  // 新构建已上线, 但 post 迁移没有执行完
  | 'post-migration-failed'
  // 新构建已上线, post 迁移也执行完了, 但库的最终状态与迁移 / 快照 / schema 对不上
  | 'verify-failed'
  // 检出变了, 整条链由新进程跑完 (结局它自己已经打印), 这里只有它的退出码
  | { relaunchedExitCode: number }

interface KunSearchDeployStep {
  command: string
  // 这一步没做成时线上会怎样, 写进告警
  consequence: string
}

export const KUN_SEARCH_PRE_ACTIVATE_STEPS: KunSearchDeployStep[] = [
  {
    command: 'pnpm search:ensure --apply --phase pre',
    consequence:
      '新代码要用的可排序 / 可过滤 / 检索字段还没下发, 依赖它们的查询会降级到 basic 引擎'
  }
]
export const KUN_SEARCH_POST_ACTIVATE_STEPS: KunSearchDeployStep[] = [
  {
    command: 'pnpm search:ensure --apply --phase post',
    consequence: '新代码不再用的字段还留在线上, 不影响查询'
  },
  {
    command: 'pnpm search:reconcile --enqueue-only --retry-failed',
    consequence:
      '这次部署改变的文档内容要等 05:00 的对账才会重写, 已隔离的行继续隔离'
  }
]

const runSearchSteps = (
  run: (command: string) => void,
  steps: KunSearchDeployStep[]
) => {
  for (const { command, consequence } of steps) {
    try {
      run(command)
    } catch {
      console.warn(
        `\n⚠ 搜索索引的部署步骤失败, 部署照常继续: ${command}。按上方报错处理后单独重跑这一条; 没处理之前${consequence}`
      )
    }
  }
}

// ref 进的是 shell 命令: 只收分支、标签、提交号会用到的字符, 也不许以 - 开头被当成选项
const DEPLOY_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/

const remoteBranchOrRef = (
  capture: (command: string) => string,
  ref: string
) => {
  const remote = `refs/remotes/origin/${ref}`
  try {
    capture(`git rev-parse --verify --quiet ${remote}`)
    return remote
  } catch {
    // 不是远端分支: 标签或提交号, 原样交给 git
    return ref
  }
}

const readHead = (capture: (command: string) => string) =>
  capture('git rev-parse HEAD').trim()

// 返回检出更新到的提交号, 以及它是不是变了 (变了就说明正在跑的部署脚本已经过时)
const checkoutTarget = (
  run: (command: string) => void,
  capture: (command: string) => string,
  ref: string | undefined
) => {
  if (ref !== undefined && !DEPLOY_REF_PATTERN.test(ref)) {
    throw new Error(`认不出要部署的版本: ${ref}`)
  }
  // 构建必须只来自这个版本: 检出里有改动 (含未跟踪的文件) 就停下, 不替人决定留不留
  const dirty = capture('git status --porcelain').trim()
  if (dirty) {
    console.error(
      `\n✗ 检出里有未提交的改动, 部署在构建之前中止, 线上不变。提交、git stash 或删掉之后重新部署:\n${dirty}`
    )
    throw new Error('检出里有未提交的改动')
  }
  const before = readHead(capture)
  try {
    if (ref === undefined) {
      run('git pull --ff-only')
    } else {
      run('git fetch origin --tags')
      // 分支名取远端的: 检出里的同名本地分支可能停在上一次 pull 的地方, 按它部署就是悄悄发了旧代码
      run(`git checkout --detach ${remoteBranchOrRef(capture, ref)}`)
    }
  } catch (error) {
    console.error(
      ref === undefined
        ? '\n✗ 更新检出失败: 部署在构建之前中止, 线上不变。上次部署指定过版本时检出停在分离的 HEAD 上: 先 git switch main, 或给出要部署的版本 (pnpm deploy:build <ref>)'
        : `\n✗ 切到 ${ref} 失败: 部署在构建之前中止, 线上不变`
    )
    throw error
  }
  const sha = readHead(capture)
  return { sha, changed: sha !== before }
}

// 新进程接手时检出必须还停在上一个进程更新到的提交上
const resumeCheckout = (
  capture: (command: string) => string,
  resumeSha: string
) => {
  const sha = readHead(capture)
  if (sha !== resumeSha) {
    throw new Error(
      `检出停在 ${sha}, 不是这次部署更新到的 ${resumeSha}: 部署期间检出被别的操作改过。部署在构建之前中止, 线上不变, 重新部署即可`
    )
  }
  return { sha, changed: false }
}

// db:migrate --dry-run 的最后一行是「共 N 个 (--phase x)」
const PLANNED_SUMMARY_PATTERN = /^共 (\d+) 个/m

export const kunCountPlannedMigrations = (dryRunOutput: string) => {
  const matched = PLANNED_SUMMARY_PATTERN.exec(dryRunOutput)
  if (!matched) {
    throw new Error(
      `认不出 db:migrate --dry-run 的输出, 无法判断有没有待执行的 post 迁移: ${dryRunOutput}`
    )
  }
  return Number(matched[1])
}

export const kunRunDeployChain = async ({
  ref,
  resumeSha,
  run,
  capture,
  loadEnv,
  preflight,
  relaunch,
  build,
  assemble,
  canary,
  activate
}: KunDeployChainDeps): Promise<KunDeployChainOutcome> => {
  const checkout =
    resumeSha === undefined
      ? checkoutTarget(run, capture, ref)
      : resumeCheckout(capture, resumeSha)
  // 检出变了就留给新进程: 目标版本的规则可能要用到还没装上的依赖
  if (!checkout.changed) {
    await loadEnv()
  }
  try {
    preflight()
  } catch (error) {
    console.error(
      `\n✗ ${error instanceof Error ? error.message : String(error)}\n  部署在构建之前中止, 线上不变`
    )
    throw error
  }
  // 依赖只随锁文件变: patch、override 与安全升级都在这一步进入构建, 不再靠人记得手动 install。
  // 在线发布不读检出里的 node_modules, 这里改写它不影响正在服务的进程
  try {
    run('pnpm install --frozen-lockfile')
  } catch (error) {
    console.error(
      '\n✗ pnpm install --frozen-lockfile 失败: 部署在构建之前中止, 线上不变。锁文件与 package.json 对不上时在本地 pnpm install 后提交锁文件'
    )
    throw error
  }
  if (checkout.changed) {
    return { relaunchedExitCode: relaunch(checkout.sha) }
  }

  // pre 迁移与线上旧代码兼容, 所以排在构建之前
  try {
    run('pnpm db:migrate --phase pre')
  } catch (error) {
    console.error('\n✗ pre 迁移失败: 部署在构建之前中止, 线上的构建没有变化')
    throw error
  }

  // 没有待执行的 post 迁移时, 库此刻就该是最终形态, 全量校验 (含表结构与库级对象)。
  // 有的话 post 要等新代码上线才执行, 它负责的删列、加约束、触发器此刻可以与期望对不上,
  // 全量比对会把带收缩的部署一律挡下。这时只确认新代码一启动就要用的表与列都已建好
  // (它们必须出自 pre 迁移), 其余留到 post 之后再比
  const hasPendingPost =
    kunCountPlannedMigrations(
      capture('pnpm -s db:migrate --phase post --dry-run')
    ) > 0
  try {
    run(
      hasPendingPost
        ? 'pnpm db:verify --phase pre --expand'
        : 'pnpm db:verify --prisma'
    )
  } catch (error) {
    console.error(
      '\n✗ 构建之前的数据库校验未通过: 部署中止, 线上的构建没有变化。按上方 db:verify 列出的项目处理后重新部署'
    )
    throw error
  }

  // schema 变了要重新生成 prisma/generated: 不指望 install 的 postinstall (依赖没变时它做不做随 pnpm 版本而定)
  run('pnpm prisma:generate')
  build()
  const releaseId = assemble()
  // 扩张只加不减, 线上的旧代码照常可用。排在金丝雀之前: 金丝雀跑的是新代码, 要看到它要用的字段
  runSearchSteps(run, KUN_SEARCH_PRE_ACTIVATE_STEPS)
  try {
    await canary(releaseId)
  } catch (error) {
    console.error(
      `\n✗ 金丝雀没有通过: 发布 ${releaseId} 没有上线, 线上不变。pre 迁移与搜索索引的扩张已执行, 两者都与线上的旧代码兼容`
    )
    throw error
  }
  try {
    await activate(releaseId)
  } catch (error) {
    console.error(
      `\n✗ 切换到 ${releaseId} 没有通过: post 迁移尚未执行。按上方切换步骤的输出确认线上在跑哪个发布 (pnpm deploy:list)`
    )
    throw error
  }

  // post 迁移需要新代码先上线。此时新构建已在运行, 失败也不回滚构建, 留给人处理后单独重跑
  const outcome = ((): KunDeployChainOutcome => {
    try {
      run('pnpm db:migrate --phase post')
    } catch {
      return 'post-migration-failed'
    }
    try {
      run('pnpm db:verify --prisma')
    } catch {
      return 'verify-failed'
    }
    return 'ok'
  })()

  // 排在 post 迁移之后: post 迁移执行成功时, 它改了的文档内容这一次对账就能发现 (失败时
  // 补跑之后要再对账一次, 见 kunReportDeployChain)。与数据库的结局无关, 照常执行
  runSearchSteps(run, KUN_SEARCH_POST_ACTIVATE_STEPS)
  return outcome
}

// 打印部署链的结局, 返回进程退出码。切换之前失败与切换没过闸门是抛错 (退出码 1, 线上的构建没变);
// 这里的 2 专指「新构建已上线, 但数据库这边没有收尾」, 两者要能从退出码上分开
export const kunReportDeployChain = (outcome: KunDeployChainOutcome) => {
  if (typeof outcome === 'object') {
    return outcome.relaunchedExitCode
  }
  if (outcome === 'post-migration-failed') {
    console.error('\n✗ post 迁移失败: 新构建已上线并在运行, 没有回滚')
    console.error(
      '  按上方的报错处理后单独重跑: pnpm db:migrate --phase post && pnpm db:verify --prisma'
    )
    console.error(
      '  配了 Meilisearch 的话再跑 pnpm search:reconcile --enqueue-only: 否则 post 迁移改到的文档要等 05:00 的对账才会重写'
    )
    return 2
  }
  if (outcome === 'verify-failed') {
    console.error(
      '\n✗ 收尾的数据库校验没有通过或没能跑完: 新构建已上线并在运行, post 迁移也已执行'
    )
    console.error(
      '  按上方 db:verify 列出的项目处理, 再跑一遍 pnpm db:verify --prisma 确认; 不处理的话下一次部署多半会在构建之前被挡住'
    )
    return 2
  }
  return 0
}
