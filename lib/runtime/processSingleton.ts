import type { KunOidcRuntime } from '~/lib/oidc/provider'
import type { KunPrismaRuntime } from '~/prisma/index'

// 每个进程只该有一份的资源 (连接池、OIDC provider) 的构造入口。
//
// 写在模块顶层的状态不是「每进程一份」: Turbopack 给每个 chunking context 各生成一份服务端运行时
// (页面走 server/chunks/ssr/, Route Handler 与 instrumentation 走 server/chunks/), 每份有自己的
// 模块缓存; 同一份运行时里, 模块还按层各有一个 id ([app-route] 与 [instrumentation] 是两个模块)。
// 同一个源文件于是被求值两到三次, 顶层的 `new pg.Pool()` 就是两到三个互不相通的池 (2026-12-06 在
// 生产构建上实测: 一个 web 进程两个池, cron 进程三个)。各层共用同一个 globalThis, 所以挂在它上面
// 的才是每进程一份。
//
// - 生产也无条件写入: 分层在生产构建里同样存在, 这不是只为 dev 热更新准备的缓存
// - create 抛错时不占槽, 下一次调用重试
// - 共享出去的对象会被别的层的代码拿到: 跨层用 instanceof 比较的类必须来自不被打包的外部包
//   (Prisma 的错误类取自 @prisma/client/runtime/client, 它与 pg 都在 Next 的
//   server-external-packages 名单里; prisma/index.ts 在加载时核对这一条, 不成立就抛错)
// - dev 下它活过热更新: 改了 create 里的配置、重新生成了 Prisma client 之后要重启 dev
//
// 下面的接口就是进程级资源的台账: 名字与槽里放的类型, 只登记真实的使用者 (只有类型导入, 不把
// 属主模块拉进来)。两处用同一个名字放不同的东西过不了类型检查。新增之前先确认那份状态在两层都
// 可达、重复了有后果 (lib/redis.ts 每层一条连接, 成本可忽略, 没有登记; 要迁它得把 client 与建连的
// 单飞状态放进同一个槽)。
// 不 import 'server-only': instrumentation 层与 esno 脚本也会加载它
export interface KunProcessSingletons {
  prisma: KunPrismaRuntime
  oidc: KunOidcRuntime
}

export const kunProcessSingleton = <N extends keyof KunProcessSingletons>(
  name: N,
  create: () => KunProcessSingletons[N]
): KunProcessSingletons[N] => {
  const key = Symbol.for(`kun.process.${name}`)
  const slots = globalThis as unknown as Record<symbol, unknown>
  if (!Object.hasOwn(slots, key)) {
    slots[key] = create()
  }
  return slots[key] as KunProcessSingletons[N]
}
