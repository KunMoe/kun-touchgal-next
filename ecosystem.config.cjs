const fs = require('fs')
const { kunReleaseLayout } = require('./scripts/release/layout.cjs')

// 在线发布在检出之外 (scripts/release/layout.cjs): current 指向 <检出>-releases/releases/<id>,
// 由 deploy:build / deploy:rollback 在两个 app 都删掉之后才切换。PM2 记下的是软链路径, 单个 worker
// 重启 (max_memory_restart) 会按 current 当时的指向起来, 不要在进程运行时手工改 current。
// 没有 current 时是旧布局: 跑检出里的 .next/standalone。切到发布布局之前的那次部署 (旧的 deployBuild
// 仍按旧布局切换) 与首次切换失败后的回退都靠这一条
const { currentLink } = kunReleaseLayout(__dirname)
const hasCurrentRelease = (() => {
  try {
    fs.lstatSync(currentLink)
    return true
  } catch {
    return false
  }
})()
const cwd = hasCurrentRelease ? currentLink : __dirname
const standaloneServer = hasCurrentRelease
  ? './server.js'
  : './.next/standalone/server.js'

// 应用的每条库连接建立时带上的会话参数。pg 驱动自己读 PGOPTIONS; 连接串里写了 options 的话以连接串为准,
// 这里的就不生效, 所以生产的 KUN_DATABASE_URL 不要带它。迁移、esno 脚本与 psql 不经过本文件, 不受影响
const PG_SESSION_OPTIONS = [
  // 事务超时 (prisma/createClient.ts 的 KUN_TX_TIMEOUT_MS) 是客户端直接销毁连接, 池随即补开新的; 库端那条
  // 后端不知道客户端已经走了, 会一直等它的锁。实测 (PG 17, 池上限 5, 一行被长期锁住) 24 秒攒到 25 条,
  // 下面的连接预算就不是硬上限了。让库在语句运行期间每 2 秒看一眼客户端还在不在, 断了就中止: 每次超时
  // 最多有 2 秒新旧重叠, 之后回到上限
  '-c client_connection_check_interval=2000',
  // 本站的查询都短, JIT 的编译开销高过收益: Meilisearch 故障时的 basic 搜索大半时间花在编译上。只关
  // 本站的连接, 不用 ALTER SYSTEM: 同一个 PG 上还有别的项目
  '-c jit=off'
].join(' ')
// web 的语句时限: 一条语句连等锁最多 30 秒, 到点由库取消 (57014), 那个请求回 500。没有它的话, 事务外的
// 语句能一直占着连接, 一个进程的池只有 20 条; 事务另有客户端的时限, 默认 5 秒。量过的最长的合法语句是删号的
// 级联删除, 生产副本上 2.2 秒 (server/account/deleteAccount.ts), 要更久的操作拆成小批。
// 生产的 postgresql.conf 给所有连接设了同样的 30 秒, 另有 lock_timeout 5 秒 (2026-12-26 实测), cron 与脚本
// 在生产上也受它们限制。这里再写一份, 换库或重置库的配置之后 web 仍有上限; cron 不靠这里限时, 另有租约与
// 停滞看门狗
const PG_WEB_STATEMENT_TIMEOUT = '-c statement_timeout=30000'

const commonEnv = {
  NODE_ENV: 'production',
  HOSTNAME: '127.0.0.1',
  // 抬高 libuv 线程池 (默认 4): 编码占槽时给同池的 fs / dns.lookup 留余量
  UV_THREADPOOL_SIZE: '8',
  PGOPTIONS: PG_SESSION_OPTIONS
}
// 不按实例号拆日志文件: 16 个 cluster 实例并进同一个 out / error 文件。kunLog 的行本身就是带 ts 的
// JSON, 不开 log_type: 'json' (会双重编码)。体积上限交给主机上的 pm2-logrotate
const mergedLogs = { merge_logs: true }
// 时间前缀 (「2026-11-26T10:41:46.407+08:00: 」) 只给 cluster 模式的 web: 那里 pm2 按每次 write
// 加一个前缀, 给 Next 自己打印的裸堆栈补上时间 (多行的只有首行带)。fork 模式的 cron 不加: pm2
// 在那里按管道分块切行 (lib/God/ForkMode.js 的 prefixLogWithDate), 一块在行中间断开时尾巴被
// 直接丢掉, 突发的日志 (出箱逐行失败) 会丢行。最初在 6.0.14 上查到, 生产用的 7.0.1 源码相同,
// 实测 2000 行 × 7 KB 丢 286 行 (不加前缀的 fork 与加了前缀的 cluster 都是 0)
const webLogs = {
  ...mergedLogs,
  log_date_format: 'YYYY-MM-DDTHH:mm:ss.SSSZ'
}

// 进程退出后隔 100ms 再拉起, 之后每次乘 1.5、最长 15 秒, 稳定运行 30 秒后归零。不设的话 PM2 不等待就重启,
// 连着十几次起不来便标成 errored、不再重启: 端口只被占几秒 (11-27 发布时的旧守护进程) 也会让全站停到人工
// 恢复。代价是起不来的进程不停在 errored, 会一直重试: 看 pm2 ls 的重启次数, 不能只看状态
const backoffRestart = { exp_backoff_restart_delay: 100 }

// web 进程的 V8 堆上限 (老生代, MB)。不设时 Node 26 给到约 4 GB, V8 不急着回收, 过载时垃圾先把内存堆过
// 下面的重启线, PM2 就换掉正忙的进程。低于那条线, 让 V8 先回收。只能写成 node_args: cluster 模式下 PM2 在
// 进程起来之后才写入 env, 放在 env 里的 NODE_OPTIONS 不生效
const WEB_HEAP_LIMIT_MB = 1024
// web 进程的内存重启线, 比堆上限多留 1 GB 给堆外内存: 图片编码用的都在堆外, 堆上限管不到。实测 (sharp
// 0.35.6) 编一次 4K 封面多占 400–660 MB, 编完 glibc 也不全还给系统, 反复编码能攒到 1.4 GB。原来是 1G:
// 12-28 生产上平时就占 700 多 MB 的进程编封面时越过它, 被换掉, 建档请求回 502。16 个进程都到线是 32 GB,
// 主机 64 GB
const WEB_MEMORY_RESTART = '2G'
// 停 web 进程 (越过重启线、部署) 时等在途请求做完的上限, 到点才 SIGKILL。PM2 默认只等 1.6 秒, 编码封面、
// 上传一类的请求会被切断、回 502。没有慢请求时进程收到 SIGINT 不到一秒就退出, 不拖长部署的停机; 有的话
// PM2 一次停两个进程, 几批都碰上慢请求时等待会累加
const WEB_KILL_TIMEOUT_MS = 30_000

// —— 库连接预算 ——
// 一个进程只有一个连接池 (prisma/index.ts), 最多开 KUN_DB_POOL_MAX 条库连接, 所以本站最多占用的库
// 连接数就是各进程的上限之和, 不取决于打包器把服务端分成几层。改实例数、预算或上限只改下面的常量:
// 「总和不超过预算」「每个 web 进程不低于下限」由算式与 scripts/release/__tests__/ecosystem.test.ts 保证
const WEB_INSTANCES = 16
// 库给本站的连接数。生产 PG (2026-12-06 实测): max_connections 1000, superuser_reserved_connections 5,
// reserved_connections 0, 角色与库上没有单独的上限; 同一个 PG 上还有 discourse、cloudreve、
// touchgal_api 三个库 (空闲时段共 13 条)。1000 − 5 − 留给其它项目的 200 − 留给运维的 95 (psql、备份、
// 迁移与对账脚本、一次性 esno 脚本各自最多 10 条的池) = 700。改了库的 max_connections 或同机多了
// 项目, 改这个数
const DB_CONNECTION_BUDGET = 700
// cron 进程: 作业原来就只用 instrumentation 层那一个 10 条的池, 容量没变。前提是它的 3001 端口不在
// nginx 的上游里 (请求它的只有部署闸门的健康探测): 有流量进来的话, 请求会和作业共用这 10 条
const CRON_POOL_MAX = 10
// web 进程的封顶: 合池之前一个进程里两个池 (页面层、Route Handler 层各 10) 的容量之和, 预算再宽也
// 不超过它。要调高先看 pg_stat_activity 里各进程是否长期顶在上限 (application_name 按进程归因)
const WEB_POOL_CEILING = 20
// 低于它说明问题已经不在应用层: 提高库的 max_connections 或另议连接复用层, 不要硬压上限
const WEB_POOL_FLOOR = 4

// 预算先扣掉 cron 的, 剩下的由 web 进程平分。金丝雀 (scripts/release/smoke.ts) 是部署时在线上进程
// 之外多起的一个 web 进程, 拿到的环境变量就是 web 的这一份, 所以按 webInstances + 1 个进程分
const kunDbPoolPlan = ({ budget, webInstances, cronPoolMax }) => {
  const webPoolMax = Math.min(
    WEB_POOL_CEILING,
    Math.floor((budget - cronPoolMax) / (webInstances + 1))
  )
  if (webPoolMax < WEB_POOL_FLOOR) {
    throw new Error(
      `库连接预算 ${budget} 扣掉 cron 的 ${cronPoolMax} 条之后, 分给 ${webInstances} 个 web 进程与金丝雀, ` +
        `每个进程只有 ${webPoolMax} 条, 低于 ${WEB_POOL_FLOOR}: 提高库的 max_connections 或减少实例数, 不要硬压上限`
    )
  }
  return {
    webPoolMax,
    cronPoolMax,
    total: webPoolMax * (webInstances + 1) + cronPoolMax
  }
}
const dbPools = kunDbPoolPlan({
  budget: DB_CONNECTION_BUDGET,
  webInstances: WEB_INSTANCES,
  cronPoolMax: CRON_POOL_MAX
})

module.exports = {
  apps: [
    {
      name: 'kun-touchgal-next',
      port: 3000,
      cwd,
      instances: WEB_INSTANCES,
      exec_mode: 'cluster',
      autorestart: true,
      ...backoffRestart,
      watch: false,
      max_memory_restart: WEB_MEMORY_RESTART,
      kill_timeout: WEB_KILL_TIMEOUT_MS,
      node_args: `--max-old-space-size=${WEB_HEAP_LIMIT_MB}`,
      script: standaloneServer,
      ...webLogs,
      // https://nextjs.org/docs/pages/api-reference/config/next-config-js/output
      env: {
        ...commonEnv,
        PORT: 3000,
        PGOPTIONS: `${PG_SESSION_OPTIONS} ${PG_WEB_STATEMENT_TIMEOUT}`,
        KUN_ENABLE_CRON: 'false',
        KUN_DB_POOL_MAX: String(dbPools.webPoolMax)
      }
    },
    {
      name: 'kun-touchgal-next-cron',
      port: 3001,
      cwd,
      instances: 1,
      autorestart: true,
      ...backoffRestart,
      watch: false,
      max_memory_restart: '1G',
      script: standaloneServer,
      ...mergedLogs,
      // PM2 停进程先发 SIGINT, 这么久还没退出才 SIGKILL (默认 1.6 秒)。须大于作业关停的宽限期
      // 加收尾 (server/cron.ts 的 KUN_JOB_SHUTDOWN_GRACE_MS)
      kill_timeout: 30000,
      env: {
        ...commonEnv,
        PORT: 3001,
        KUN_ENABLE_CRON: 'true',
        KUN_DB_POOL_MAX: String(dbPools.cronPoolMax),
        // 信号交给作业层 (server/cron.ts): 不设的话 Next 收到信号关掉 HTTP 就直接退出, 在途
        // 作业被当成崩溃。只能加在 cron 进程上: web 进程设了它, 收到信号时不会先关 HTTP
        NEXT_MANUAL_SIG_HANDLE: 'true'
      }
    }
  ],
  // PM2 只取 apps, 这个键给测试用: 预算与算式
  kunDbConnections: { budget: DB_CONNECTION_BUDGET, plan: kunDbPoolPlan }
}
