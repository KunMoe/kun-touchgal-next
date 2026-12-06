import 'dotenv/config'
import pg from 'pg'
import {
  createKunPrismaClient,
  statementNameGenerator
} from '~/prisma/createClient'
import { Prisma } from '~/prisma/generated/prisma/client'
import { isPrismaTransactionConflict } from '~/server/db/txErrors'
import { kunServerEnv } from '~/config/env.server'
import { kunLog } from '~/lib/log.server'
import { kunProcessSingleton } from '~/lib/runtime/processSingleton'

// 这个进程的数据库运行时: 一个连接池与架在它上面的 client。每个进程只构造一次 (下面的
// kunProcessSingleton): 本模块在一个进程里会被求值两到三次 (页面层、Route Handler 层、cron 进程
// 再加 instrumentation 层), 在模块顶层直接建池就是两到三个互不相通的池, 一边排满了队, 另一边
// 的空闲连接也借不过来。收成一份之后, 一个进程最多开 KUN_DB_POOL_MAX 条库连接; 生产上各进程的
// 上限由 ecosystem.config.cjs 从库的连接预算算出来, 总和不超过预算由那里的算式与测试保证。
// 以后按类别拆池 (T66) 也落在这里: 拆出来的池是另一个登记了名字的单例, 计入同一条预算式
const createKunPrismaRuntime = () => {
  const { max, pm2Name, pm2Instance } = kunServerEnv.dbPool()

  const pool = new pg.Pool({
    connectionString: `${process.env.KUN_DATABASE_URL}`,
    max,
    // pg_stat_activity 里按进程归因: PM2 管的进程是 kun:<app 名>:<实例号>, 其余
    // (金丝雀、dev、esno 脚本) 是 kun:pid:<进程号>。连接串里自带 application_name 时以连接串为准
    application_name: pm2Name
      ? `kun:${pm2Name}:${pm2Instance ?? process.pid}`
      : `kun:pid:${process.pid}`,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    // 连接上的 TCP keepalive: 对端消失 (网络把连接黑洞掉、库所在的主机宕机) 时, 挂在这条连接上的
    // 查询最终报错, 而不是永远等下去 —— 心跳租约下, 等下去的作业会一直占着它的锁, 直到停滞看门狗
    // 放开 (server/jobs/lease.ts)。首个探测在连接空闲 10 秒后发, 之后的间隔与次数取系统默认 (Linux
    // 75 秒 × 9 次, 约 11 分钟判死)。库在算的长查询不受影响: 对端的 TCP 栈照样应答探测。
    // 没设 query_timeout: 最长的合法查询还没在生产上确认
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    // 空闲取用是 LIFO, 最热的连接在有流量期间永不空闲; 定期回收给每条连接上
    // 只增不减的 prepared statement (实测 24~63 KB/条) 一个时间上界。
    maxLifetimeSeconds: 1800
  })

  // 空闲连接上的错误 (库重启、连接被对端掐断): adapter 自己的监听只进 debug, 这里记一条节流后的
  // error。adapter 在 dispose 时只摘掉它自己的那个监听
  pool.on('error', (error) => kunLog('dep.pg_pool_error', {}, error))

  return {
    pool,
    prisma: createKunPrismaClient(pool),
    // 构造这份运行时的那一层看到的错误类, 给下面的核对用
    knownRequestError: Prisma.PrismaClientKnownRequestError
  }
}

export type KunPrismaRuntime = ReturnType<typeof createKunPrismaRuntime>

const runtime = kunProcessSingleton('prisma', createKunPrismaRuntime)

// client 是别的层构造的时候, 它抛出的错误要能被本层的 `instanceof Prisma.PrismaClientKnownRequestError`
// 认出来 (唯一约束冲突、记录不存在的分支都靠它)。这成立是因为 Prisma 的 runtime 是不被打包的外部包,
// 每个进程只加载一份。哪天升级之后它被打进了各层自己的包, 后求值的那一层在这里抛错, 它的入口
// 全部回 500: 生产构建启动时就预加载两层的入口, 部署链的金丝雀 (两层的入口都请求) 会先撞上;
// dev 里是第一个落到另一层的请求。不等到线上把这些分支悄悄变成「未知错误」
if (runtime.knownRequestError !== Prisma.PrismaClientKnownRequestError) {
  throw new Error(
    'prisma 运行时被别的层构造, 但两层的 Prisma.PrismaClientKnownRequestError 不是同一个类: ' +
      '@prisma/client 的 runtime 不再是每进程一份的外部包, 跨层共享 client 的前提不成立 (见 lib/runtime/processSingleton.ts)'
  )
}

const { prisma } = runtime

export type { KunDb, KunTx } from '~/prisma/createClient'
export { isPrismaTransactionConflict, prisma, statementNameGenerator }
