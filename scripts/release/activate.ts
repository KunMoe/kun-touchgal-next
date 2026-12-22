// 把线上切到一个发布: 停掉全部应用 → 换 current → 启动 → 闸门 (每个 app 的进程都 online 且跑在声明的
// Node 上, 每个端口的 /api/health 回的是这个发布) → 观察期 (见 soak), 不过就切回原来的发布 (首次切换时
// 删掉 current, ecosystem.config.cjs 回退到检出里的旧构建)。结局写进发布目录的标记 (history.ts)。
//
// current 只在全部应用都删掉之后才换 (原因见 layout.ts 文件头)。部署链在切换成功之后才执行 post 迁移
// (scripts/deployChain.ts), 所以这里的自动回滚不会落到库结构不兼容的旧代码上。闸门与 PM2 的失败一律
// 作为返回值交出去, 不抛: 部署链要据此决定退出码, 并且照样打印发生了什么
import {
  KUN_RELEASE_ACTIVATED,
  KUN_RELEASE_ROLLED_BACK,
  isKnownGoodRelease,
  isReleaseActivated,
  isReleaseRolledBack,
  markReleaseActivated,
  markReleaseRolledBack,
  planReleasePrune
} from './history'
import {
  listReleases,
  readCurrentReleaseId,
  removeRelease,
  switchCurrentRelease
} from './layout'
import { diffReleaseEnv } from './releaseEnv'
import type { ReleaseId, ReleaseLayout } from './layout'
import type { KunAppSpec, KunPm2, KunPm2Process } from './pm2'

export interface KunHealth {
  status: number
  release: string | null
}

export interface ActivateDeps {
  layout: ReleaseLayout
  pm2: KunPm2
  apps: readonly KunAppSpec[]
  // 期望的 process.versions.node (不带 v), 取自 .node-version
  expectedNode: string
  // 没有应答 (连不上、超时) 时是 null
  fetchHealth(port: number): Promise<KunHealth | null>
  sleep(ms: number): Promise<void>
  log(message: string): void
  now?: () => number
  // 闸门每次启动应用之后的时限 (重启守护进程之后重新计), 默认 120 秒
  gateTimeoutMs?: number
  // 默认 1 秒
  pollMs?: number
  // 闸门通过之后的观察期 (见 soak), 默认 30 秒; 不计入 gateTimeoutMs
  soakMs?: number
}

export type ActivationResult =
  | { ok: true; id: ReleaseId; previous: ReleaseId | null; pruned: ReleaseId[] }
  | {
      ok: false
      id: ReleaseId
      // current 有没有换到过 id。停应用就出错时是 false: id 没有跑过, 这次失败说明不了它的好坏
      switched: boolean
      // null 是旧布局 (检出里的构建)
      rolledBackTo: ReleaseId | null
      reason: string
      // 回滚本身没做成, 或做完了但健康检查没过: 线上可能不在任何一个发布上, 要人看
      rollbackFailed?: string
    }

type FailedActivation = Extract<ActivationResult, { ok: false }>

// envChanged: 目标与原来在线的发布取值不同的配置键 (只有键名), 没能比较时是 null
export type RollbackResult =
  | (Extract<ActivationResult, { ok: true }> & { envChanged: string[] | null })
  | FailedActivation

interface GateWait {
  deps: ActivateDeps
  now: () => number
  pollMs: number
  timeoutSeconds: number
  deadline: number
  // 每拿到一次进程列表都过一遍, 有问题时返回原因
  inspect: (processes: readonly KunPm2Process[]) => string | null
}

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

const labelOf = (id: ReleaseId | null) => id ?? '检出里的旧构建 (旧布局)'

// 等待期间每看一次进程列表都核对两件事。errored 是 PM2 放弃重启之后的终态。重启次数比第一次看到这个
// 进程时多, 说明它在等待期间退出过: 起来超过 min_uptime (1 秒) 才退出的进程 (Next 已经启动、在
// instrumentation 的 register() 里退出) PM2 每次都当成正常重启, 永远到不了 errored, 只看状态会一直
// 等到时限。基线按 pm_id 记在第一次看到它时, 不假定新起的进程从 0 数起
const watchProcesses = () => {
  const firstSeen = new Map<number, number>()
  return (processes: readonly KunPm2Process[]): string | null => {
    const errored = [
      ...new Set(
        processes
          .filter((proc) => proc.status === 'errored')
          .map((proc) => proc.name)
      )
    ]
    if (errored.length > 0) {
      return `${errored.join(', ')} 的进程是 errored (PM2 已放弃重启)`
    }
    const restarted = new Map<string, number>()
    for (const proc of processes) {
      const baseline = firstSeen.get(proc.pmId)
      if (baseline === undefined) {
        firstSeen.set(proc.pmId, proc.restarts)
      } else if (proc.restarts > baseline) {
        restarted.set(
          proc.name,
          (restarted.get(proc.name) ?? 0) + proc.restarts - baseline
        )
      }
    }
    if (restarted.size === 0) {
      return null
    }
    return `${[...restarted]
      .map(([name, count]) => `${name} 重启了 ${count} 次`)
      .join(', ')} (进程退出后被 PM2 拉起: 启动即退出?)`
  }
}

const startWait = (deps: ActivateDeps): GateWait => {
  const now = deps.now ?? Date.now
  const timeoutMs = deps.gateTimeoutMs ?? 120_000
  return {
    deps,
    now,
    pollMs: deps.pollMs ?? 1000,
    timeoutSeconds: Math.round(timeoutMs / 1000),
    deadline: now() + timeoutMs,
    inspect: watchProcesses()
  }
}

// 每个 app 都有 instances 个 online 的进程才算起来了
const waitOnline = async (
  wait: GateWait
): Promise<KunPm2Process[] | string> => {
  const { pm2, apps, sleep } = wait.deps
  for (;;) {
    const processes = pm2.list()
    const broken = wait.inspect(processes)
    if (broken !== null) {
      return broken
    }
    const pending = apps.flatMap((app) => {
      const online = processes.filter(
        (proc) => proc.name === app.name && proc.status === 'online'
      ).length
      return online < app.instances
        ? [`${app.name} ${online}/${app.instances}`]
        : []
    })
    if (pending.length === 0) {
      return processes
    }
    if (wait.now() >= wait.deadline) {
      return `${wait.timeoutSeconds} 秒内进程没有全部 online: ${pending.join(', ')}`
    }
    await sleep(wait.pollMs)
  }
}

const describeNodes = (processes: readonly KunPm2Process[]) =>
  [
    ...new Set(
      processes.map(
        (proc) => `${proc.name} 在 ${proc.nodeVersion ?? '未知版本'}`
      )
    )
  ].join(', ')

const describeHealth = (health: KunHealth | null) =>
  health === null
    ? '没有应答'
    : `${health.status}, release=${health.release ?? 'null'}`

// release 为 null 时 (回到旧布局) 有 HTTP 应答就算起来了: 旧构建的 .env 里没有发布 id, 更早的构建
// 连 /api/health 都没有 (回 404)。只认 200 的话, 旧布局明明在服务也会被报成回滚失败。
// 每一轮也看一次进程列表: 一个 app 在反复退出时它的端口永远不应答, 不必等到时限; 别的端口应答了也
// 不算数, 所以在判定这一轮之前看
const waitHealthy = async (
  wait: GateWait,
  release: ReleaseId | null
): Promise<string | null> => {
  const { apps, fetchHealth, pm2, sleep } = wait.deps
  for (const app of apps) {
    for (;;) {
      const health = await fetchHealth(app.port)
      const broken = wait.inspect(pm2.list())
      if (broken !== null) {
        return broken
      }
      if (
        release === null
          ? health !== null
          : health?.status === 200 && health.release === release
      ) {
        break
      }
      if (wait.now() >= wait.deadline) {
        return `${app.name} (端口 ${app.port}) 的 /api/health ${wait.timeoutSeconds} 秒内${release === null ? '没有应答' : `没有回 200 与 release=${release}`}, 最后一次是 ${describeHealth(health)}`
      }
      await sleep(wait.pollMs)
    }
  }
  return null
}

// 进程的 Node 版本由子进程起来之后经 IPC 报给 PM2 (pm2 的 lib/God/ClusterMode.js), 刚 online 时可能还没报
// (null): 等到每个进程都报了再比, 看第一眼就下结论会把还没报上来的当成不一致
const waitNodeVersions = async (
  wait: GateWait
): Promise<KunPm2Process[] | string> => {
  const { sleep } = wait.deps
  for (;;) {
    const processes = await waitOnline(wait)
    if (typeof processes === 'string') {
      return processes
    }
    const unsettled = processes.filter((proc) => proc.nodeVersion === null)
    if (unsettled.length === 0) {
      return processes
    }
    if (wait.now() >= wait.deadline) {
      return `${wait.timeoutSeconds} 秒内进程没有报上 Node 版本: ${describeNodes(unsettled)}`
    }
    await sleep(wait.pollMs)
  }
}

// 闸门过了之后再看 soakMs 才算上线: 金丝雀不开 cron, cron 的作业要等第一次触发 (审核 15 秒、出箱 1 分钟)
// 才开始跑, 在第一次触发时崩溃的 cron 过得了闸门。这段时间 web 已经在服务新发布, 不增加停机。期间每一轮
// 沿用闸门的重启基线看进程列表, 结束时每个端口再查一次健康
const soak = async (wait: GateWait, id: ReleaseId): Promise<string | null> => {
  const { apps, fetchHealth, log, pm2, sleep } = wait.deps
  const soakMs = wait.deps.soakMs ?? 30_000
  const until = wait.now() + soakMs
  log(`闸门通过, 再观察 ${Math.round(soakMs / 1000)} 秒`)
  while (wait.now() < until) {
    await sleep(Math.min(wait.pollMs, until - wait.now()))
    const broken = wait.inspect(pm2.list())
    if (broken !== null) {
      return `观察期内 ${broken}`
    }
  }
  for (const app of apps) {
    const health = await fetchHealth(app.port)
    if (health?.status !== 200 || health.release !== id) {
      return `观察期结束时 ${app.name} (端口 ${app.port}) 的 /api/health 是 ${describeHealth(health)}, 期望 200 与 release=${id}`
    }
  }
  return null
}

// 通过时返回 null, 否则返回原因
const runGate = async (
  deps: ActivateDeps,
  id: ReleaseId
): Promise<string | null> => {
  const { pm2, expectedNode, log } = deps
  let wait = startWait(deps)
  log(`启动应用 (${id})`)
  pm2.startAll()
  const reported = await waitNodeVersions(wait)
  if (typeof reported === 'string') {
    return reported
  }
  const mismatched = reported.filter(
    (proc) => proc.nodeVersion !== expectedNode
  )
  if (mismatched.length > 0) {
    // PM2 守护进程常驻, 拉起的应用跑在它启动时的 node 上。应用删掉之后再杀守护进程 (见 pm2.ts 的
    // restartDaemon), pnpm start 用当前 shell 的 node 拉起新的; 时限与重启基线都重新计
    log(
      `进程的 Node 与 .node-version 的 ${expectedNode} 不一致 (${describeNodes(mismatched)}), 停掉应用、重启 PM2 守护进程后再启动`
    )
    pm2.stopAll()
    await pm2.restartDaemon()
    wait = startWait(deps)
    log(`启动应用 (${id})`)
    pm2.startAll()
    const restarted = await waitNodeVersions(wait)
    if (typeof restarted === 'string') {
      return `重启守护进程之后${restarted}`
    }
    const still = restarted.filter((proc) => proc.nodeVersion !== expectedNode)
    if (still.length > 0) {
      return `重启守护进程之后进程的 Node 仍与 ${expectedNode} 不一致: ${describeNodes(still)}`
    }
  }
  const unhealthy = await waitHealthy(wait, id)
  if (unhealthy !== null) {
    return unhealthy
  }
  return soak(wait, id)
}

const describeCurrent = (layout: ReleaseLayout) => {
  try {
    return labelOf(readCurrentReleaseId(layout))
  } catch (error) {
    return errorMessage(error)
  }
}

// 回到 target 并启动 (target 为 null 是删掉 current 回到旧布局)。尽力而为: 没做成的写进返回值, 不抛。
// 健康检查用一份新的时限, 不过只报告、没有观察期: 进程已经起来, 再回滚也没有更早的地方可去
const restore = async (
  deps: ActivateDeps,
  target: ReleaseId | null
): Promise<string | undefined> => {
  const { layout, pm2, log } = deps
  let unhealthy: string | null
  try {
    if (readCurrentReleaseId(layout) === target) {
      // 前进的那一步在切换之前就失败了 (停应用出错): current 没动过, 应用可能已被删掉一部分或全部。
      // 不再停一次 (同样的错多半再出一次, 结果什么都没起来): pnpm start 是 startOrRestart, 缺的起来、
      // 在的重启, 跑的都是 current 指向的这一个
      log(`current 没有换过, 仍是 ${labelOf(target)}, 启动应用`)
    } else {
      pm2.stopAll()
      switchCurrentRelease(layout, target)
      log(`current → ${labelOf(target)}, 启动应用`)
    }
    pm2.startAll()
    unhealthy = await waitHealthy(startWait(deps), target)
    // 闸门重启过守护进程的话 dump 里是旧的列表, 起来之后都要存一次
    pm2.save()
  } catch (error) {
    return `回滚到 ${labelOf(target)} 没有做完: ${errorMessage(error)}。current 现在是 ${describeCurrent(layout)}, 用 pm2 ls 确认进程`
  }
  if (unhealthy !== null) {
    return `已回滚到 ${labelOf(target)} 并启动, 但健康检查没有通过: ${unhealthy}`
  }
  log(`已回滚到 ${labelOf(target)}`)
  return undefined
}

const nowOf = (deps: ActivateDeps) => new Date((deps.now ?? Date.now)())

// 标记写不进去不改变结局, 只提醒
const recordActivated = (deps: ActivateDeps, id: ReleaseId) => {
  try {
    markReleaseActivated(deps.layout, id, nowOf(deps))
  } catch (error) {
    deps.log(
      `⚠ 没能写 ${id} 的 ${KUN_RELEASE_ACTIVATED}: ${errorMessage(error)}。没有这个标记的发布换下来之后不会成为默认的回滚目标, 还会被清理`
    )
  }
}

const recordRolledBack = (deps: ActivateDeps, id: ReleaseId) => {
  try {
    markReleaseRolledBack(deps.layout, id, nowOf(deps))
  } catch (error) {
    deps.log(
      `⚠ 没能写 ${id} 的 ${KUN_RELEASE_ROLLED_BACK}: ${errorMessage(error)}。它仍可能成为默认的回滚目标`
    )
  }
}

// 部署在闸门或观察期里被打断 (Ctrl-C、SSH 断开后手工 pnpm start) 的发布可能一直在线, 却没有标记: 不补上,
// 换下来之后它就不是默认的回滚目标, 还会被当成没上线过的删掉。只有停应用之前看得出它在不在服务, 所以在
// 这里查。不能见到它在线就补: 打断的原因可能正是它起不来, 补了就成了默认的回滚目标
const confirmLive = async (deps: ActivateDeps, live: ReleaseId) => {
  const { layout, apps, fetchHealth, log } = deps
  if (isReleaseActivated(layout, live) || isReleaseRolledBack(layout, live)) {
    return
  }
  for (const app of apps) {
    const health = await fetchHealth(app.port)
    if (health?.status !== 200 || health.release !== live) {
      log(
        `⚠ 在线的 ${live} 上线时没有走完观察期, 现在 ${app.name} (端口 ${app.port}) 的 /api/health 是 ${describeHealth(health)}: 不补记成上线过, 它不会成为默认的回滚目标`
      )
      return
    }
  }
  log(`在线的 ${live} 上线时没有走完观察期, 现在应答正常, 补记成上线过`)
  recordActivated(deps, live)
}

// 停 → 切 → 闸门, 不过就回到 fallback (原来在线的那一个)。成功之后的 save 与清理由调用方做
const switchWithGate = async (
  deps: ActivateDeps,
  id: ReleaseId,
  fallback: ReleaseId | null
): Promise<FailedActivation | null> => {
  const { layout, pm2, log } = deps
  if (fallback !== null) {
    await confirmLive(deps, fallback)
  }
  let reason: string | null
  let switched = false
  try {
    log('停止应用')
    pm2.stopAll()
    switchCurrentRelease(layout, id)
    switched = true
    log(`current → ${id}`)
    reason = await runGate(deps, id)
  } catch (error) {
    reason = errorMessage(error)
  }
  if (reason === null) {
    return null
  }
  log(`✗ ${id} 没有通过闸门: ${reason}`)
  log(`回滚到 ${labelOf(fallback)}`)
  const rollbackFailed = await restore(deps, fallback)
  return rollbackFailed === undefined
    ? { ok: false, id, switched, rolledBackTo: fallback, reason }
    : {
        ok: false,
        id,
        switched,
        rolledBackTo: fallback,
        reason,
        rollbackFailed
      }
}

// 闸门已过, 线上已在新发布上: save 失败不改变结局, 只提醒
const saveAfterSuccess = (deps: ActivateDeps) => {
  try {
    deps.pm2.save()
  } catch (error) {
    deps.log(
      `⚠ pm2 save 失败, 主机重启后 PM2 可能拉不起应用: ${errorMessage(error)}。手工执行 pm2 save`
    )
  }
}

// 清理失败不影响这次部署, 下次部署再删
const pruneReleases = (
  deps: ActivateDeps,
  id: ReleaseId,
  previous: ReleaseId | null
): ReleaseId[] => {
  const { layout, log } = deps
  let planned: ReleaseId[]
  try {
    planned = planReleasePrune(
      layout,
      listReleases(layout).map((manifest) => manifest.id),
      id,
      previous
    )
  } catch (error) {
    log(`⚠ 列不出旧发布, 这次不清理: ${errorMessage(error)}`)
    return []
  }
  const pruned: ReleaseId[] = []
  for (const old of planned) {
    try {
      removeRelease(layout, old)
      pruned.push(old)
      log(`删除旧发布 ${old}`)
    } catch (error) {
      log(`⚠ 删除旧发布 ${old} 失败: ${errorMessage(error)}`)
    }
  }
  return pruned
}

// current 认不出 (不是指向 releases/ 的软链) 时抛错, 这时还什么都没动
export const activateRelease = async (
  deps: ActivateDeps,
  id: ReleaseId
): Promise<ActivationResult> => {
  const previous = readCurrentReleaseId(deps.layout)
  const failed = await switchWithGate(deps, id, previous)
  if (failed) {
    // 部署链通常接着把它删掉; 回滚也没做成时它留着备查, 这个标记让它不成为回滚目标、下次被清理
    recordRolledBack(deps, id)
    return failed
  }
  recordActivated(deps, id)
  saveAfterSuccess(deps)
  return { ok: true, id, previous, pruned: pruneReleases(deps, id, previous) }
}

// 目标带着自己的配置回来 (见 releaseEnv.ts), 闸门只看 /api/health, 作废的库密码、密钥它看不出来。
// 所以停应用之前比一遍、列出不同的键名。只提醒不拦, 读不到也照常回滚: .env 坏了也要能回滚
const warnEnvChanges = (
  deps: ActivateDeps,
  current: ReleaseId,
  to: ReleaseId
): string[] | null => {
  try {
    const keys = diffReleaseEnv(deps.layout, current, to)
    if (keys.length > 0) {
      deps.log(
        `⚠ 配置会一起换成 ${to} 自带的 .env, 与在线的 ${current} 有 ${keys.length} 个键不同: ${keys.join(', ')}`
      )
    }
    return keys
  } catch (error) {
    deps.log(
      `⚠ 配置会一起换成 ${to} 自带的 .env, 没能与在线的 ${current} 比较: ${errorMessage(error)}`
    )
    return null
  }
}

// 切回一个旧发布, 闸门与观察期与部署相同, 不过就切回原来的, 并把目标标成被回滚过; 不清理。
// 不给 target 时是比在线发布更早、上线过且没被回滚过的最新一个; 指定的 target 只要在发布列表里就照办,
// 不是这样的发布只提醒。
// 前提不满足 (旧布局在线、target 不存在) 时抛错, 这时还什么都没动
export const rollbackTo = async (
  deps: ActivateDeps,
  target?: ReleaseId
): Promise<RollbackResult> => {
  const { layout } = deps
  const current = readCurrentReleaseId(layout)
  if (current === null) {
    throw new Error(
      `${layout.currentLink} 不存在: 在线的是检出里的旧构建, 没有可以回滚的发布`
    )
  }
  const ids = listReleases(layout).map((manifest) => manifest.id)
  const to =
    target ?? ids.find((id) => id < current && isKnownGoodRelease(layout, id))
  if (to === undefined) {
    throw new Error(
      `没有比在线的 ${current} 更早、上线过且没被回滚过的发布; 要切到别的发布就指定 id (pnpm deploy:list 列出现有的)`
    )
  }
  if (!ids.includes(to)) {
    throw new Error(
      `${to} 不在 ${layout.releasesDir} 的发布里, 现有: ${ids.join(', ') || '无'}`
    )
  }
  if (to === current) {
    throw new Error(`${to} 就是在线的发布`)
  }
  if (!isReleaseActivated(layout, to)) {
    deps.log(`⚠ ${to} 没有上线过 (没有 ${KUN_RELEASE_ACTIVATED}), 按指定切过去`)
  }
  if (isReleaseRolledBack(layout, to)) {
    deps.log(`⚠ ${to} 被回滚过 (有 ${KUN_RELEASE_ROLLED_BACK}), 按指定切过去`)
  }
  const envChanged = warnEnvChanges(deps, current, to)
  const failed = await switchWithGate(deps, to, current)
  if (failed) {
    // 不标的话, 不给 target 再回滚还是选中它, 更早的好发布永远轮不到, 下次部署成功后的清理还可能删掉
    // 好的、留下它。切回 current 也没做成时照样标: 两个都坏的时候正要靠下一次选到更早的。没切过去的
    // 不标: 标了会让清理删掉一个没有问题的发布
    if (failed.switched) {
      recordRolledBack(deps, to)
    }
    return failed
  }
  recordActivated(deps, to)
  // 往回切才算从它回滚: 指定了更新的发布往前切时, 原来在线的那个没有问题
  if (to < current) {
    recordRolledBack(deps, current)
  }
  saveAfterSuccess(deps)
  return { ok: true, id: to, previous: current, pruned: [], envChanged }
}

// 闸门、回滚与部署链共用: 连不上、超时都是 null; 应答不是 JSON 或没有 release 时 release 为 null
export const kunFetchHealth = async (
  port: number
): Promise<KunHealth | null> => {
  let response: Response
  try {
    response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(3000)
    })
  } catch {
    return null
  }
  let release: string | null = null
  try {
    const body = (await response.json()) as { release?: unknown } | null
    release = typeof body?.release === 'string' ? body.release : null
  } catch {
    // 应答体不是 JSON, 或读到一半超时
  }
  return { status: response.status, release }
}
